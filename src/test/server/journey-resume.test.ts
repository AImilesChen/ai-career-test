import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Run inside the fixture's plan, irrespective of the machine clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-08-06T12:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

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
      async all() {
        if (sql.includes("WHERE o.user_id=? AND o.plan IN ('resume','report_to_resume_addon')")) return { results: [{
          order_id: 'resume_order', user_id: 'user_owner', assessment_id: 'assessment_owner', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', created_at: '2026-08-01T00:00:00.000Z',
          activation_id: 'resume_order', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_local_date: '2026-10-30', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
          growth_plan_id: 'growth_owner', growth_status: 'active', growth_expires_local_date: '2026-10-30', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
        }] };
        return { results: [] };
      },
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
  expandResumePolishEvidence,
  listResumeProjects,
  projectDto,
  resolveResumeDraftTemplate,
  resumeRetention,
  selectVersionDocument,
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

  it('expands and applies AI wording per achievement bullet without replacing the full experience', () => {
    const evidence = [{
      id: 'resume_evidence_experience_12345678', evidence_type: 'experience',
      fact_text: 'Engineer\nAcme\nReduced latency by 20%\nLed migration',
      details_json: JSON.stringify({ role: 'Engineer', employer: 'Acme', highlights: 'Reduced latency by 20%\nLed migration' }),
      user_asserted: 1, confirmed: 1, version: 1, source_type: 'user_asserted', created_at: '2026-08-10T00:00:00Z',
    }];
    const expanded = expandResumePolishEvidence(evidence);
    expect(expanded.source.map((item) => item.factText)).toEqual(['Reduced latency by 20%', 'Led migration']);
    const selected = selectVersionDocument(evidence, [{ id: 'resume_section_12345678', section_type: 'experience', content_json: JSON.stringify([evidence[0].id]), position: 0, version: 1 }], [
      { id: 'resume_suggestion_12345678', evidence_ids_json: JSON.stringify([evidence[0].id]), suggestion_text: '[aict-bullet:1]\nMigration led', decision: 'accepted' },
    ]);
    expect(selected.evidence[0].factText).toContain('Reduced latency by 20%');
    expect(selected.evidence[0].factText).toContain('Migration led');
    expect((selected.evidence[0].details as Record<string, string>).highlights).toBe('Reduced latency by 20%\nMigration led');

    const duplicateText = [{ ...evidence[0], fact_text: 'Engineer\nLed migration\nLed migration', details_json: JSON.stringify({ role: 'Engineer', employer: 'Led migration', highlights: 'Led migration' }) }];
    const duplicateSelected = selectVersionDocument(duplicateText, [{ id: 'resume_section_12345678', section_type: 'experience', content_json: JSON.stringify([evidence[0].id]), position: 0, version: 1 }], [
      { id: 'resume_suggestion_87654321', evidence_ids_json: JSON.stringify([evidence[0].id]), suggestion_text: '[aict-bullet:0]\nMigration led', decision: 'accepted' },
    ]);
    expect(duplicateSelected.evidence[0].factText).toBe('Engineer\nLed migration\nMigration led');
    expect(expandResumePolishEvidence([{ ...evidence[0], details_json: null }]).source).toEqual([]);
  });

  it('uses the persisted export retention column in the workspace list query', async () => {
    flags.RESUME_BUILDER_V2_ENABLED = 'true';
    const result = await listResumeProjects(new Request('https://aicareertest.work/v1/resume-projects'));
    expect(result).toEqual({ projects: [] });
    const listQuery = calls.find((call) => call.sql.includes('FROM resume_projects_v2 p'))?.sql || '';
    expect(listQuery).toContain('x.object_delete_at>?');
    expect(listQuery).not.toContain('x.expires_at');
  });

  it('derives workspace progress and PDF state only from persisted readiness signals', () => {
    const base = { id: 'resume_1', title: 'My resume', selected_template: 'modern', status: 'draft', version: 4, created_at: '2026-08-01T00:00:00.000Z', updated_at: '2026-08-10T00:00:00.000Z', delete_at: '2026-08-31T00:00:00.000Z', target_role: 'Sustainability Coordinator' };
    expect(projectDto({ ...base, has_full_name: 1, has_contact: 1, has_target_role: 1, has_content: 0, has_export: 0, has_current_export: 0 })).toMatchObject({
      targetRole: 'Sustainability Coordinator', deleteAt: '2026-08-31T00:00:00.000Z', readiness: { readyCount: 3, total: 4, next: 'Add at least one content section' }, pdfStatus: 'not_generated',
    });
    expect(projectDto({ ...base, has_full_name: 1, has_contact: 1, has_target_role: 1, has_content: 1, has_export: 1, has_current_export: 0 })).toMatchObject({
      readiness: { readyCount: 4, total: 4, next: 'Update your generated resume' }, pdfStatus: 'needs_update',
    });
    expect(projectDto({ ...base, has_full_name: 1, has_contact: 1, has_target_role: 1, has_content: 1, has_export: 1, has_current_export: 1 })).toMatchObject({
      readiness: { readyCount: 4, total: 4, next: 'Review your generated resume' }, pdfStatus: 'pdf_ready',
    });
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
