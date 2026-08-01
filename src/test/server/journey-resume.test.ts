import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ sql: string; values: unknown[] }> = [];
const flags = { RESUME_BUILDER_V2_ENABLED: 'false' };
const db = {
  prepare(sql: string) {
    const call = { sql, values: [] as unknown[] };
    calls.push(call);
    return {
      bind(...values: unknown[]) { call.values = values; return this; },
      async first() {
        if (sql.includes('FROM growth_entitlement_activations')) return { plan_days: 30 };
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        return null;
      },
      async all() { return { results: [] }; },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, ...flags }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { GET as listResumeProjectsRoute } from '@/app/api/v1/resume-projects/route';
import {
  assertAcceptedSuggestion,
  assertVersionEvidence,
  listResumeProjects,
  resolveResumeDraftTemplate,
  resumeRetention,
  validateCreateResumeProjectInput,
  validateResumeDraftInput,
} from '@/lib/server/journey-resume';

describe('Batch4 Resume Builder v2 contracts', () => {
  beforeEach(() => { calls.length = 0; flags.RESUME_BUILDER_V2_ENABLED = 'false'; });

  it('fails closed before auth or D1 when the server flag is absent, false, or invalid', async () => {
    for (const value of [undefined, 'false', 'TRUE', 'yes']) {
      if (value === undefined) delete (flags as { RESUME_BUILDER_V2_ENABLED?: string }).RESUME_BUILDER_V2_ENABLED;
      else flags.RESUME_BUILDER_V2_ENABLED = value;
      await expect(listResumeProjects(new Request('https://aicareertest.work/v1/resume-projects')))
        .rejects.toMatchObject({ status: 404, code: 'FEATURE_DISABLED' });
      expect(calls).toHaveLength(0);
    }
  });

  it('returns the generic private 404 contract from the public API route while disabled', async () => {
    flags.RESUME_BUILDER_V2_ENABLED = 'false';
    const response = await listResumeProjectsRoute(new Request('https://aicareertest.work/v1/resume-projects'));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: 'FEATURE_DISABLED', message: 'FEATURE_DISABLED' } });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(calls).toHaveLength(0);
  });

  it('rejects accepting a suggestion without source evidence', () => {
    expect(() => assertAcceptedSuggestion('accepted', [])).toThrowError(expect.objectContaining({ status: 422, code: 'INVALID_STATE_TRANSITION' }));
    expect(() => assertAcceptedSuggestion('accepted', ['evidence_1'])).not.toThrow();
  });

  it('rejects versions containing unconfirmed user asserted facts', () => {
    expect(() => assertVersionEvidence([{ id: 'evidence_1', userAsserted: true, confirmed: false }]))
      .toThrowError(expect.objectContaining({ status: 422, code: 'INVALID_STATE_TRANSITION' }));
    expect(() => assertVersionEvidence([{ id: 'evidence_1', userAsserted: true, confirmed: true }])).not.toThrow();
  });

  it('uses 30-day private retention, 7-day export retention and 15-minute download handles', () => {
    const at = new Date('2026-07-30T00:00:00.000Z');
    expect(resumeRetention(at)).toEqual({
      privateDeleteAt: '2026-08-29T00:00:00.000Z',
      exportDeleteAt: '2026-08-06T00:00:00.000Z',
      downloadExpiresAt: '2026-07-30T00:15:00.000Z',
    });
  });

  it('validates and preserves a supported template on project creation and draft save', () => {
    expect(validateCreateResumeProjectInput({ title: 'Research CV', template: 'academic-research' }).template).toBe('academic-research');
    const draft = validateResumeDraftInput({
      template: 'one-page-focus',
      evidence: [{ id: 'evidence_12345678', evidenceType: 'experience', factText: 'Reduced reporting time by 70%.' }],
      sections: [{ id: 'section_12345678', sectionType: 'experience', evidenceIds: ['evidence_12345678'], position: 0 }],
    });
    expect(draft.template).toBe('one-page-focus');
    const legacyDraft = validateResumeDraftInput({
      evidence: [{ id: 'evidence_12345678', evidenceType: 'experience', factText: 'Reduced reporting time by 70%.' }],
      sections: [{ id: 'section_12345678', sectionType: 'experience', evidenceIds: ['evidence_12345678'], position: 0 }],
    });
    expect(legacyDraft.template).toBeUndefined();
    expect(resolveResumeDraftTemplate(legacyDraft.template, 'academic-research')).toBe('academic-research');
    expect(resolveResumeDraftTemplate(undefined, 'unknown')).toBe('modern');
    expect(() => validateCreateResumeProjectInput({ title: 'Bad template', template: 'custom' })).toThrowError(expect.objectContaining({ status: 422, code: 'JSON_REQUIRED' }));
  });
});
