import { describe, expect, it } from 'vitest';
import { markResumeEvidenceDirty, normalizeTemplate, serializeResumeDraft, templateAfterProjectReload } from '@/components/journey/PrivateResumeBuilder';

describe('Resume Builder writable draft DTO', () => {
  it('preserves an unsaved layout selection across reload-producing editor actions', () => {
    expect(templateAfterProjectReload('classic', 'academic-research', true)).toBe('academic-research');
    expect(templateAfterProjectReload('classic', 'academic-research', false)).toBe('classic');
  });

  it('normalizes every untrusted template value at the export boundary', () => {
    for (const template of ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus']) {
      expect(normalizeTemplate(template)).toBe(template);
    }
    expect(normalizeTemplate('custom')).toBe('modern');
    expect(normalizeTemplate(null)).toBe('modern');
  });

  it('strips every read-only field from a loaded evidence DTO', () => {
    type InputEvidence = Parameters<typeof serializeResumeDraft>[0][number];
    const payload = serializeResumeDraft([{
      id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Led launch',
      sourceType: 'user_asserted', userAsserted: true, confirmed: true,
      version: 9, etag: '"9"', createdAt: '2026-07-30T10:00:00Z', updatedAt: '2026-07-30T11:00:00Z',
    } as InputEvidence], 'resume_project_12345678', 'project-portfolio');

    expect(payload.template).toBe('project-portfolio');
    expect(payload.evidence).toEqual([{
      id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Led launch',
      sourceType: 'user_asserted', userAsserted: true, confirmed: true,
    }]);
    expect(JSON.stringify(payload)).not.toMatch(/version|etag|createdAt|updatedAt/);
  });

  it('clears persisted confirmation metadata as soon as fact text changes locally', () => {
    const dirty = markResumeEvidenceDirty({
      id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Old fact',
      sourceType: 'user_asserted', userAsserted: true, confirmed: true, version: 4, etag: '"4"',
    }, 'Edited but not saved');
    expect(dirty).toEqual({
      id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Edited but not saved',
      sourceType: 'user_asserted', userAsserted: true, confirmed: false,
    });
  });
});
