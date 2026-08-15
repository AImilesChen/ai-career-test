import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResumeFontAssetKey, ResumeFontLoader } from '../../lib/server/resume-pipeline';

function fontPath(key: ResumeFontAssetKey): string {
  if (key === 'emoji-sequences') return 'noto-emoji-sequences.ttf.gz';
  return `${key.startsWith('emoji-') ? 'emoji' : 'cjk'}/${key}.ttf.gz`;
}

export const testResumeFontLoader: ResumeFontLoader = async (key) =>
  new Uint8Array(await readFile(resolve(process.cwd(), 'public/internal-fonts', fontPath(key))));
