import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function pageFiles(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) return pageFiles(path);
    return entry.name === 'page.tsx' ? [path] : [];
  });
}

describe('page metadata title template', () => {
  it('does not hard-code the brand suffix already added by the root layout', () => {
    const offenders = pageFiles(join(process.cwd(), 'src', 'app')).filter((path) => {
      const source = readFileSync(path, 'utf8');
      return /title\s*:\s*(?:'[^']*\| AI Career Test'|`[^`]*\| AI Career Test`)/.test(source);
    });

    expect(offenders).toEqual([]);
  });
});
