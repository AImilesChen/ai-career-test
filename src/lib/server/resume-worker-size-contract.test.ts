import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const fontFiles = [
  'noto-sans-regular.ttf.gz',
  'droid-sans-fallback-full.ttf.gz',
  'symbola-emoji.ttf.gz',
];

describe('Cloudflare Worker font asset size contract', () => {
  it('loads compressed resume fonts from static assets instead of embedding multi-megabyte base64 strings in the Worker', () => {
    const pipeline = readFileSync(resolve(root, 'src/lib/server/resume-pipeline.ts'), 'utf8');
    expect(pipeline).not.toContain("from './resume-font-assets'");
    expect(pipeline).toContain('ASSETS.fetch');
    expect(existsSync(resolve(root, 'src/lib/server/resume-font-assets.ts'))).toBe(false);
    for (const file of fontFiles) {
      expect(existsSync(resolve(root, 'public/internal-fonts', file))).toBe(true);
    }
  });
});
