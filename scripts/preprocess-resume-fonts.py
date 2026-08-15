#!/usr/bin/env python3
"""Build small, runtime-subsettable resume font chunks for pdf-lib/fontkit."""

from __future__ import annotations

import argparse
import gzip
import io
import shutil
from pathlib import Path

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "public" / "internal-fonts"
MANIFEST = ROOT / "src" / "lib" / "server" / "resume-font-chunks.ts"
FONT_JOBS = {
    "cjk": {
        "source": FONT_DIR / "droid-sans-fallback-full.ttf.gz",
        "output": FONT_DIR / "cjk",
        "bucket_size": 256,
        "decompose": True,
    },
    "emoji": {
        "source": FONT_DIR / "symbola-emoji.ttf.gz",
        "output": FONT_DIR / "emoji",
        "bucket_size": 64,
        "decompose": False,
    },
}


def unicode_mapping(font: TTFont) -> dict[int, str]:
    mapping: dict[int, str] = {}
    for table in font["cmap"].tables:
        if table.isUnicode():
            mapping.update(table.cmap)
    return mapping


def decompose_composites(font: TTFont) -> None:
    if "glyf" not in font:
        return
    glyph_set = font.getGlyphSet()
    glyf = font["glyf"]
    for name in font.getGlyphOrder():
        if not glyf[name].isComposite():
            continue
        recording = DecomposingRecordingPen(glyph_set)
        glyph_set[name].draw(recording)
        pen = TTGlyphPen(None)
        recording.replay(pen)
        glyf[name] = pen.glyph()


def normalized_source(source: Path, decompose: bool) -> tuple[bytes, set[int]]:
    font = TTFont(io.BytesIO(gzip.decompress(source.read_bytes())), recalcBBoxes=True, recalcTimestamp=False)
    codepoints = set(unicode_mapping(font))
    if decompose:
        # fontkit can omit high-ID component outlines while subsetting large CJK
        # fonts. Expand components before chunking so every runtime chunk contains
        # ordinary contours with low, deterministic glyph IDs.
        decompose_composites(font)
    if "head" in font:
        setattr(font["head"], "modified", 0)
        setattr(font["head"], "created", 0)
    buffer = io.BytesIO()
    font.save(buffer, reorderTables=True)
    return buffer.getvalue(), codepoints


def subset_chunk(source_bytes: bytes, codepoints: set[int]) -> bytes:
    font = TTFont(io.BytesIO(source_bytes), recalcBBoxes=True, recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.layout_features = []
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.name_languages = [0x409]
    options.recalc_timestamp = False
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    if "head" in font:
        setattr(font["head"], "modified", 0)
        setattr(font["head"], "created", 0)
    buffer = io.BytesIO()
    font.save(buffer, reorderTables=True)
    return buffer.getvalue()


def chunk_name(kind: str, start: int) -> str:
    return f"{kind}-u{start:05x}.ttf.gz"


def build_job(kind: str, source: Path, output: Path, bucket_size: int, decompose: bool) -> None:
    source_bytes, source_codepoints = normalized_source(source, decompose)
    buckets: dict[int, set[int]] = {}
    for codepoint in source_codepoints:
        start = codepoint // bucket_size * bucket_size
        buckets.setdefault(start, set()).add(codepoint)

    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True)
    written_codepoints: set[int] = set()
    for start, expected in sorted(buckets.items()):
        runtime_bytes = subset_chunk(source_bytes, expected)
        runtime_font = TTFont(io.BytesIO(runtime_bytes), lazy=False)
        actual = set(unicode_mapping(runtime_font))
        if actual != expected:
            raise RuntimeError(f"Unicode coverage changed in {kind} bucket U+{start:05X}")
        if decompose and "glyf" in runtime_font:
            composites = sum(runtime_font["glyf"][name].isComposite() for name in runtime_font.getGlyphOrder())
            if composites:
                raise RuntimeError(f"Composite glyphs remain in {kind} bucket U+{start:05X}: {composites}")
        (output / chunk_name(kind, start)).write_bytes(gzip.compress(runtime_bytes, compresslevel=9, mtime=0))
        written_codepoints.update(actual)

    if written_codepoints != source_codepoints:
        raise RuntimeError(f"Unicode coverage changed across {kind} chunks")
    print(f"{kind}: wrote {len(buckets)} chunks covering {len(source_codepoints)} codepoints")


def check_job(kind: str, source: Path, output: Path, bucket_size: int, decompose: bool) -> None:
    source_font = TTFont(io.BytesIO(gzip.decompress(source.read_bytes())), lazy=False)
    expected_all = set(unicode_mapping(source_font))
    actual_all: set[int] = set()
    expected_starts = {codepoint // bucket_size * bucket_size for codepoint in expected_all}
    actual_files = {path.name for path in output.glob("*.ttf.gz")}
    expected_files = {chunk_name(kind, start) for start in expected_starts}
    if actual_files != expected_files:
        raise SystemExit(f"Chunk set mismatch: {kind}")
    for path in sorted(output.glob("*.ttf.gz")):
        font = TTFont(io.BytesIO(gzip.decompress(path.read_bytes())), lazy=False)
        mapping = set(unicode_mapping(font))
        if decompose and "glyf" in font:
            composites = sum(font["glyf"][name].isComposite() for name in font.getGlyphOrder())
            if composites:
                raise SystemExit(f"Composite glyphs remain: {path.name}={composites}")
        actual_all.update(mapping)
    if actual_all != expected_all:
        raise SystemExit(f"Unicode coverage mismatch: {kind}")
    print(f"{kind}: ok chunks={len(actual_files)} codepoints={len(actual_all)}")


def write_or_check_manifest(check: bool) -> None:
    keys = sorted(
        path.name.removesuffix('.ttf.gz')
        for family in ('cjk', 'emoji')
        for path in (FONT_DIR / family).glob('*.ttf.gz')
    )
    lines = [
        '// Generated by scripts/preprocess-resume-fonts.py. Do not edit manually.',
        'export const SUPPORTED_RESUME_FONT_CHUNKS = new Set([',
        *[f"  '{key}'," for key in keys],
        ']);',
        '',
    ]
    content = '\n'.join(lines)
    if check:
        if not MANIFEST.exists() or MANIFEST.read_text(encoding='utf-8') != content:
            raise SystemExit('resume_font_chunk_manifest_out_of_date')
        print(f'manifest: ok chunks={len(keys)}')
        return
    MANIFEST.write_text(content, encoding='utf-8')
    print(f'manifest: wrote chunks={len(keys)}')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='verify committed runtime chunks')
    args = parser.parse_args()
    for kind, job in FONT_JOBS.items():
        if args.check:
            check_job(kind, **job)
        else:
            build_job(kind, **job)
    write_or_check_manifest(args.check)


if __name__ == '__main__':
    main()
