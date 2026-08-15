import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const fontFiles = [
  'noto-sans-regular.ttf.gz',
  'cjk/cjk-u04e00.ttf.gz',
  'emoji/emoji-u1f3c0.ttf.gz',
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

  it('keeps CJK and emoji embedding subsetted at runtime', () => {
    const pipeline = readFileSync(resolve(root, 'src/lib/server/resume-pipeline.ts'), 'utf8');
    expect(pipeline).toContain("const bucketSize = emoji ? 64 : 256");
    expect(pipeline).toContain("return `${family}/${key}.ttf.gz`");
    expect(pipeline).toContain('MAX_RESUME_FONT_CHUNKS = 48');
    expect(pipeline).toContain('RESUME_FONT_FETCH_BATCH_SIZE = 6');
    expect(existsSync(resolve(root, 'src/lib/server/resume-font-chunks.ts'))).toBe(true);
    expect(pipeline.match(/embedFont\([^\n]+\{ subset: true \}\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(pipeline).not.toContain('{ subset: false }');
  });
});
