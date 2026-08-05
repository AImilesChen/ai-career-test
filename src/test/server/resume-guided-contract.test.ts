import { describe, expect, it } from 'vitest';
import { selectVersionDocument, validateResumeDraftInput, validateResumeVersionInput } from '@/lib/server/journey-resume';

describe('guided resume server contract', () => {
  it('preserves structured fields with each private evidence item', () => {
    const parsed = validateResumeDraftInput({
      evidence: [{
        id: 'resume_evidence_12345678', evidenceType: 'profile', factText: 'Alex Morgan · alex@example.com · Product Manager',
        details: { fullName: 'Alex Morgan', email: 'alex@example.com', targetRole: 'Product Manager' },
      }],
      sections: [{ id: 'resume_section_profile_12345678', sectionType: 'profile', evidenceIds: ['resume_evidence_12345678'], position: 0 }],
      template: 'modern',
    });
    expect(parsed.evidence[0].details).toEqual({ fullName: 'Alex Morgan', email: 'alex@example.com', targetRole: 'Product Manager' });
  });

  it('allows an intentionally empty replacement draft so clearing all evidence persists', () => {
    expect(validateResumeDraftInput({ evidence: [], sections: [], template: 'modern' })).toEqual({
      evidence: [], sections: [], template: 'modern',
    });
  });

  it('requires one explicit truth confirmation to generate a version', () => {
    expect(validateResumeVersionInput({ accuracyConfirmed: true })).toEqual({ accuracyConfirmed: true });
    for (const body of [{}, { accuracyConfirmed: false }, { accuracyConfirmed: 'true' }, { accuracyConfirmed: true, extra: true }]) {
      expect(() => validateResumeVersionInput(body)).toThrowError(expect.objectContaining({ code: 'JSON_REQUIRED', status: 422 }));
    }
  });

  it('uses original wording without suggestions and substitutes only accepted AI wording', () => {
    const evidence = [
      { id: 'resume_evidence_12345678', user_asserted: 1, confirmed: 1, fact_text: 'Original wording', evidence_type: 'experience', source_type: 'user_asserted', version: 1, created_at: 'now' },
    ];
    const sections = [{ id: 'resume_section_12345678', section_type: 'experience', content_json: '["resume_evidence_12345678"]', position: 0, version: 1, updated_at: 'now' }];
    expect(selectVersionDocument(evidence, sections, []).evidence[0].factText).toBe('Original wording');
    const accepted = [{ id: 'resume_suggestion_12345678', suggestion_text: 'Improved wording', evidence_ids_json: '["resume_evidence_12345678"]', decision: 'accepted' }];
    expect(selectVersionDocument(evidence, sections, accepted).evidence[0].factText).toBe('Improved wording');
    const rejected = [{ ...accepted[0], decision: 'rejected' }];
    expect(selectVersionDocument(evidence, sections, rejected).evidence[0].factText).toBe('Original wording');
  });
});
