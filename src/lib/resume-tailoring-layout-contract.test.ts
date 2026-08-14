import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(`${process.cwd()}/src/app/globals.css`, 'utf8');

describe('resume tailoring review readability contract', () => {
  it('keeps review and rail copy above the former 10–11px footnote scale', () => {
    expect(css).toMatch(/\.resume-v5-tailor-evidence li span\{[^}]*font-size:14px;[^}]*line-height:1\.55/);
    expect(css).toMatch(/\.resume-v5-suggestion header>span\{[^}]*font-size:12px/);
    expect(css).toMatch(/\.resume-v5-suggestion header strong\{[^}]*font-size:13px/);
    expect(css).toMatch(/\.resume-v5-copy p\{[^}]*font-size:15px;[^}]*line-height:1\.6/);
    expect(css).toMatch(/\.resume-v5-provenance\{[^}]*font-size:13px;[^}]*line-height:1\.55/);
    expect(css).toMatch(/\.resume-v5-tailor-rail \.resume-v5-panel p[^}]*\{[^}]*font-size:14px/);
  });

  it('keeps the generation recovery primary action visually primary', () => {
    expect(css).toMatch(/\.resume-v5-generation-error \.btn-primary\{[^}]*background:var\(--teal2\);[^}]*border:1px solid var\(--teal2\);[^}]*color:#fff;[^}]*text-decoration:none/);
    expect(css).toMatch(/\.resume-v5-generation-error \.btn-secondary\{[^}]*background:transparent;[^}]*border:0;[^}]*color:#7b1915;[^}]*text-decoration:underline/);
  });

  it('keeps the mobile version template rail within the 390px viewport', () => {
    const mobile = css.slice(css.indexOf('@media(max-width:600px)'));
    expect(mobile).toContain('.resume-v5-template-list{grid-template-columns:1fr}');
    expect(mobile).not.toContain('.resume-v5-template-list{grid-template-columns:repeat(3,1fr)}');
  });
});
