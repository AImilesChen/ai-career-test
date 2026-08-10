import { describe, expect, it } from 'vitest';
import {
  buildDeterministicCoverLetter,
  coverLetterProjectListDto,
  validateCreateCoverLetterInput,
  validateCoverLetterSectionsForVersion,
} from '@/lib/server/journey-cover-letter';

const evidence = [
  { id: 'resume_evidence_alpha123', factText: 'Led a cross-functional launch for a private career product.', confirmed: true },
  { id: 'resume_evidence_beta1234', factText: 'Improved activation by 18% through onboarding experiments.', confirmed: true },
];

describe('Cover Letter deterministic and factual contract', () => {
  it('requires a resume version, owned job target, JD and exactly 2-3 unique evidence ids', () => {
    expect(validateCreateCoverLetterInput({
      title: 'Product role cover letter', resumeVersionId: 'resume_version_12345678', targetId: 'journey_target_12345678',
      evidenceIds: evidence.map((item) => item.id), tone: 'professional', lengthCode: 'standard',
    })).toMatchObject({ tone: 'professional', lengthCode: 'standard' });
    for (const evidenceIds of [[], [evidence[0].id], [evidence[0].id, evidence[0].id], [...evidence.map((item) => item.id), 'resume_evidence_gamma123', 'resume_evidence_delta123']]) {
      expect(() => validateCreateCoverLetterInput({ title: 'x', resumeVersionId: 'resume_version_12345678', targetId: 'journey_target_12345678', evidenceIds, tone: 'warm', lengthCode: 'short' })).toThrow();
    }
  });

  it('generates only deterministic onsite text with paragraph lineage', () => {
    const sections = buildDeterministicCoverLetter({ roleTitle: 'Product Manager', companyName: 'Example Co', jdText: 'Lead product launches and improve activation.', tone: 'professional', lengthCode: 'standard', evidence });
    expect(sections.length).toBeGreaterThanOrEqual(3);
    expect(sections.every((section) => section.evidenceIds.length > 0)).toBe(true);
    expect(sections.map((section) => section.sectionText).join('\n')).toContain(evidence[0].factText);
    expect(JSON.stringify(sections)).not.toMatch(/OpenRouter|OpenAI|fetch\(|send|email/i);
  });

  it('rejects an accepted version with missing lineage, unconfirmed facts or invented numbers', () => {
    const valid = buildDeterministicCoverLetter({ roleTitle: 'Product Manager', companyName: 'Example Co', jdText: 'Lead product launches and improve activation.', tone: 'concise', lengthCode: 'short', evidence });
    expect(() => validateCoverLetterSectionsForVersion(valid.map((item) => ({ ...item, decision: 'accepted' })), evidence, 'Lead product launches and improve activation.')).not.toThrow();
    expect(() => validateCoverLetterSectionsForVersion([{ ...valid[0], evidenceIds: [], decision: 'accepted' }], evidence, 'Lead product launches.')).toThrow();
    expect(() => validateCoverLetterSectionsForVersion(valid.map((item) => ({ ...item, sectionText: `${item.sectionText} Increased revenue by 77%.`, decision: 'accepted' })), evidence, 'Lead product launches.')).toThrow();
    expect(() => validateCoverLetterSectionsForVersion(valid.map((item) => ({ ...item, sectionText: `${item.sectionText} Managed an international engineering team.`, decision: 'accepted' })), evidence, 'Lead product launches.')).toThrow();
    expect(() => validateCoverLetterSectionsForVersion(valid.map((item) => ({ ...item, decision: 'accepted' })), [{ ...evidence[0], confirmed: false }, evidence[1]], 'Lead product launches.')).toThrow();
  });

  it('returns user-readable resume and target context for project cards', () => {
    expect(coverLetterProjectListDto({
      id: 'cover_project_12345678', resume_version_id: 'resume_version_12345678', target_id: 'journey_target_12345678',
      title: 'Acme application', tone: 'professional', length_code: 'standard', status: 'draft', version: 2,
      resume_title: 'Product Resume', resume_version: 4, role_title: 'Product Manager', company_name: 'Acme',
      created_at: '2026-08-09T12:00:00.000Z', updated_at: '2026-08-10T12:00:00.000Z',
    })).toMatchObject({
      title: 'Acme application', resumeTitle: 'Product Resume', resumeVersion: 4, roleTitle: 'Product Manager', companyName: 'Acme',
    });
  });
});
