import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(`${process.cwd()}/src/app/globals.css`, 'utf8');

describe('R3 Batch 2 mobile containment', () => {
  it('contains public catalog shells and long headings at 390px', () => {
    expect(css).toMatch(/\.journey-public\{[^}]*min-width:0;[^}]*max-width:100%;[^}]*overflow-x:clip/);
    expect(css).toContain('.journey-public .shell{min-width:0;max-width:100%}');
    expect(css).toMatch(/@media\(max-width:600px\)[\s\S]*\.journey-public \.shell\{width:calc\(100% - 32px\)/);
    expect(css).toContain('overflow-wrap:anywhere');
    expect(css).toContain('font-size:clamp(2.2rem,11vw,3rem)');
  });
});
