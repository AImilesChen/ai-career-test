import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(`${process.cwd()}/src/app/practice.css`, 'utf8');
const mobile = css.slice(css.indexOf('@media(max-width:620px)'));

describe('Batch3 P1 mobile practice editor contract', () => {
  it('keeps save state viewport-fixed above the mobile workspace navigation', () => {
    expect(mobile).toMatch(/\.practice-save-state\{[^}]*position:fixed/);
    expect(mobile).toMatch(/\.practice-save-state\{[^}]*top:calc\(64px/);
    expect(mobile).toMatch(/\.practice-save-state\{[^}]*z-index:55/);
    expect(mobile).not.toMatch(/\.practice-save-state\{[^}]*position:static/);
  });

  it('reserves bottom space and prevents mobile editor overflow', () => {
    expect(mobile).toMatch(/\.practice-shell\{[^}]*padding:[^;}]*calc\(92px \+ env\(safe-area-inset-bottom\)\)/);
    expect(mobile).toMatch(/\.practice-shell\{[^}]*overflow-x:hidden/);
    expect(css).toContain('grid-template-columns:minmax(0,1fr) 300px');
  });
});
