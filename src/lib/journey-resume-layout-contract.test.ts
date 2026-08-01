import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (relative: string) => readFileSync(`${process.cwd()}/${relative}`, 'utf8');

describe('private resume text layout contract', () => {
  it('limits the narrow checkbox grid to labels and keeps status copy in a normal text flow', () => {
    const css = source('src/app/globals.css');
    const builder = source('src/components/journey/PrivateResumeBuilder.tsx');
    const coverLetter = source('src/components/journey/PrivateCoverLetterBuilder.tsx');

    expect(css).toMatch(/label\.resume-confirm\{[^}]*display:grid;[^}]*grid-template-columns:22px 1fr/);
    expect(css).not.toMatch(/(?:^|[},])\.resume-confirm\{[^}]*grid-template-columns:22px 1fr/);
    expect(css).toMatch(/\.resume-confirm-message\{[^}]*display:block/);
    expect(builder).not.toMatch(/<p className="resume-confirm">/);
    expect(builder.match(/<p className="resume-confirm-message">/g)).toHaveLength(3);
    expect(coverLetter).toContain('<label className="resume-confirm"');
  });
});
