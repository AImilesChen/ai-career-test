import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResumeFontKey, ResumeFontLoader } from '../../lib/server/resume-pipeline';

const files: Record<ResumeFontKey, string> = {
  latin: 'noto-sans-regular.ttf.gz',
  cjk: 'droid-sans-fallback-full.ttf.gz',
  emoji: 'symbola-emoji.ttf.gz',
};

export const testResumeFontLoader: ResumeFontLoader = async (key) =>
  new Uint8Array(await readFile(resolve(process.cwd(), 'public/internal-fonts', files[key])));
