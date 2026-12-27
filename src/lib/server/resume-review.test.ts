import { describe, it, expect } from 'vitest';
import { buildDiagnostic, mapEvidence } from './resume-pipeline';

describe('review evidence and privacy', () => {
  it.each(['2023 – Present', '2021 - 2024', 'Nov 2020 – Feb 2022'])('treats %s as context only', (dates) => {
    const r = mapEvidence(
      'Experience\n' + dates + '\nEducation\n2013 – Present',
      'Required: 2 years of experience in analytics.',
    );
    expect(r.evidence[0]).toMatchObject({ state: 'ambiguous', spanIds: ['span-2'] });
  });
  it('never treats a date or time in a role as proof of skill duration', () => {
    const r = mapEvidence(
      'Experience\n2023 - Present\nBuilt dashboards in Python',
      'Required: 2 years of Python experience.',
    );
    expect(r.evidence[0].state).not.toBe('supported');
  });
  it('rejects education dates as proof of tenure', () => {
    const r = mapEvidence('Education\n2023 - Present', 'Required: 2 years of experience in analytics.');
    expect(r.evidence[0].state).toBe('missing_evidence');
  });
  it('explains degree subject uncertainty without claiming eligibility', () => {
    const r = mapEvidence(
      'Education\nBSc in Statistics',
      'Required: Bachelor’s degree in Statistics or a related field.',
    );
    expect(r.evidence[0].state).toBe('ambiguous');
    expect(r.evidence[0].rationale).toContain('field of study');
  });
  it('keeps writing hints out of scoring and source text out of diagnostic JSON', () => {
    const d = buildDiagnostic('Experience\n• Reduced processing time by 50% with SecretProduct.');
    expect(d.rulesVersion).toBe('ats-d-v4.0');
    expect(d.score).toBe(70);
    expect(d.score).toBe(buildDiagnostic('Experience\n• Reduced processing time with SecretProduct.').score);
    expect(JSON.stringify(d)).not.toContain('SecretProduct');
    expect(d.writing[0].rule).toBe('impact');
  });
});
