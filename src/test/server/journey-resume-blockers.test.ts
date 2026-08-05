import { describe, expect, it } from 'vitest';
import {
  assertResumeCsrf,
  formatResumeEtag,
  normalizeResumeEvidenceForSave,
  resumeEvidenceVersionForSave,
  parseResumeEtag,
  selectVersionDocument,
  validateCreateResumeProjectInput,
  validateResumeDraftInput,
} from '@/lib/server/journey-resume';

describe('Resume Builder v2 blocker contracts', () => {
  it('accepts standard quoted and weak ETags but rejects malformed versions', () => {
    expect(formatResumeEtag(7)).toBe('"7"');
    expect(parseResumeEtag('"7"')).toBe(7);
    expect(parseResumeEtag('W/"7"')).toBe(7);
    for (const value of ['7', '"0"', '"1.2"', '"abc"', '*', null]) {
      expect(() => parseResumeEtag(value)).toThrowError(expect.objectContaining({ code: 'VERSION_CONFLICT', status: 409 }));
    }
  });

  it('requires the session token, readable csrf cookie, and csrf header to match', () => {
    const good = new Request('https://aicareertest.work/v1/resume-projects/p/drafts', {
      method: 'POST',
      headers: { cookie: '__aict_csrf=csrf-123', 'x-csrf-token': 'csrf-123' },
    });
    expect(() => assertResumeCsrf(good, 'csrf-123')).not.toThrow();
    for (const headers of [
      { cookie: '__aict_csrf=csrf-123' },
      { 'x-csrf-token': 'csrf-123' },
      { cookie: '__aict_csrf=wrong', 'x-csrf-token': 'csrf-123' },
      { cookie: '__aict_csrf=csrf-123', 'x-csrf-token': 'wrong' },
    ] as Array<Record<string, string>>) {
      const request = new Request(good.url, { method: 'POST', headers });
      expect(() => assertResumeCsrf(request, 'csrf-123')).toThrowError(expect.objectContaining({ code: 'CSRF_REJECTED', status: 403 }));
    }
  });

  it('strictly rejects malformed, duplicated, and overlong draft fields', () => {
    const valid = {
      evidence: [{ id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Led launch', sourceType: 'user_asserted', userAsserted: true, confirmed: true }],
      sections: [{ id: 'resume_section_12345678', sectionType: 'experience', evidenceIds: ['resume_evidence_12345678'], position: 0 }],
    };
    const parsed = validateResumeDraftInput(valid);
    expect(parsed.evidence[0].confirmed).toBe(false);
    const invalid = [
      { ...valid, extra: true },
      { ...valid, evidence: [null] },
      { ...valid, evidence: [...valid.evidence, { ...valid.evidence[0] }] },
      { ...valid, evidence: [{ ...valid.evidence[0], id: 'x'.repeat(181) }] },
      { ...valid, evidence: [{ ...valid.evidence[0], extra: true }] },
      { ...valid, evidence: [{ ...valid.evidence[0], sourceType: 42 }] },
      { ...valid, evidence: [{ ...valid.evidence[0], sourceType: '' }] },
      { ...valid, evidence: [{ ...valid.evidence[0], userAsserted: 'true' }] },
      { ...valid, evidence: [{ ...valid.evidence[0], confirmed: 1 }] },
      { ...valid, sections: [null] },
      { ...valid, sections: [{ ...valid.sections[0], evidenceIds: ['resume_evidence_12345678', 7] }] },
      { ...valid, sections: [{ ...valid.sections[0], position: '0' }] },
      { ...valid, sections: [...valid.sections, { ...valid.sections[0], id: 'resume_section_other' }] },
      { ...valid, sections: [{ ...valid.sections[0], evidenceIds: ['resume_evidence_12345678', 'resume_evidence_12345678'] }] },
      { ...valid, sections: [{ ...valid.sections[0], position: 1 }, { ...valid.sections[0], id: 'resume_section_other', position: 1 }] },
    ];
    for (const body of invalid) expect(() => validateResumeDraftInput(body)).toThrowError(expect.objectContaining({ code: 'JSON_REQUIRED', status: 422 }));
  });

  it('derives evidence lineage and confirmation from server-owned state, never client claims', () => {
    const input = [
      { id: 'resume_evidence_new12345', evidenceType: 'experience', factText: 'Invented client fact', sourceType: 'ats_confirmed:spoof', userAsserted: false, confirmed: true },
      { id: 'resume_evidence_verified1', evidenceType: 'experience', factText: 'Verified ATS fact', sourceType: 'user_asserted', userAsserted: true, confirmed: false },
      { id: 'resume_evidence_confirm1', evidenceType: 'project', factText: 'Confirmed user fact', sourceType: 'user_asserted', userAsserted: true, confirmed: false },
      { id: 'resume_evidence_changed1', evidenceType: 'project', factText: 'Edited verified fact', sourceType: 'ats_confirmed', userAsserted: false, confirmed: true },
    ];
    const existing = [
      { id: 'resume_evidence_verified1', evidence_type: 'experience', fact_text: 'Verified ATS fact', source_type: 'ats_confirmed:source-1', user_asserted: 0, confirmed: 1 },
      { id: 'resume_evidence_confirm1', evidence_type: 'project', fact_text: 'Confirmed user fact', source_type: 'user_asserted', user_asserted: 1, confirmed: 1 },
      { id: 'resume_evidence_changed1', evidence_type: 'project', fact_text: 'Original verified fact', source_type: 'ats_confirmed:source-2', user_asserted: 0, confirmed: 1 },
    ];
    expect(normalizeResumeEvidenceForSave(input, existing)).toEqual([
      { ...input[0], sourceType: 'user_asserted', userAsserted: true, confirmed: false },
      { ...input[1], sourceType: 'ats_confirmed:source-1', userAsserted: false, confirmed: true },
      { ...input[2], sourceType: 'user_asserted', userAsserted: true, confirmed: true },
      { ...input[3], sourceType: 'user_asserted', userAsserted: true, confirmed: false },
    ]);
  });

  it('increments persisted evidence versions when content changes so stale confirmation ETags cannot match', () => {
    const existing = { id: 'resume_evidence_12345678', evidence_type: 'experience', fact_text: 'Original fact', version: 4 };
    expect(resumeEvidenceVersionForSave({ id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Original fact' }, existing)).toBe(4);
    expect(resumeEvidenceVersionForSave({ id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Changed fact' }, existing)).toBe(5);
    expect(resumeEvidenceVersionForSave({ id: 'resume_evidence_new12345', evidenceType: 'experience', factText: 'New fact' }, undefined)).toBe(1);
  });

  it('strictly rejects malformed create-project target and ATS candidate fields', () => {
    expect(validateCreateResumeProjectInput({ title: 'PM resume', targetCareerId: null, targetJobId: null, atsCandidateIds: [] })).toEqual({
      title: 'PM resume', targetCareerId: null, targetJobId: null, atsCandidateIds: [], template: 'modern',
    });
    for (const body of [
      { title: 'PM resume', targetCareerId: 7 },
      { title: 'PM resume', targetJobId: false },
      { title: 'PM resume', atsCandidateIds: 'resume_suggestion_12345678' },
      { title: 'PM resume', atsCandidateIds: ['resume_suggestion_12345678', 7] },
      { title: 'PM resume', atsCandidateIds: [''] },
      { title: 'PM resume', atsCandidateIds: ['x'.repeat(181)] },
      { title: 'PM resume', atsCandidateIds: ['resume_suggestion_12345678', 'resume_suggestion_12345678'] },
    ]) expect(() => validateCreateResumeProjectInput(body)).toThrowError(expect.objectContaining({ code: 'JSON_REQUIRED', status: 422 }));
  });

  it('blocks unresolved suggestions and preserves original evidence unless improved wording is accepted', () => {
    const evidence = [
      { id: 'accepted', user_asserted: 0, confirmed: 1, fact_text: 'Accepted fact', evidence_type: 'experience', source_type: 'ats_confirmed' },
      { id: 'rejected', user_asserted: 0, confirmed: 1, fact_text: 'Rejected wording', evidence_type: 'experience', source_type: 'ats_confirmed' },
      { id: 'unconfirmed', user_asserted: 1, confirmed: 0, fact_text: 'Unconfirmed claim', evidence_type: 'experience', source_type: 'user_asserted' },
    ];
    const sections = [{ id: 'section', section_type: 'experience', content_json: JSON.stringify(['accepted', 'rejected', 'unconfirmed']), position: 0, version: 1, updated_at: 'now' }];
    expect(() => selectVersionDocument(evidence, sections, [{ id: 'pending', decision: 'pending', evidence_ids_json: '["accepted"]' }])).toThrowError(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION', status: 409 }));
    const selected = selectVersionDocument(evidence, sections, [
      { id: 'yes', decision: 'accepted', evidence_ids_json: '["accepted"]' },
      { id: 'no', decision: 'rejected', evidence_ids_json: '["rejected"]' },
    ]);
    expect(selected.evidence.map((item) => item.id)).toEqual(['accepted', 'rejected']);
    expect(selected.sections[0].evidenceIds).toEqual(['accepted', 'rejected']);
    expect(JSON.stringify(selected)).toContain('Rejected wording');
    expect(JSON.stringify(selected)).not.toContain('Unconfirmed claim');
  });
});
