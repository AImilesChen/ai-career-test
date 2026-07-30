import { describe, expect, it } from 'vitest';
import {
  JOURNEY_FLAGS,
  JourneyError,
  assertJourneyMutation,
  assertOwner,
  featureEnabled,
  journeyAccessPolicy,
  normalizeMoney,
  retentionDeadlines,
  safeAuditEvent,
  validateJourneyLink,
} from './journey-contract';

describe('Career Journey R3 foundation contract', () => {
  it('defines exactly eight fail-closed server flags', () => {
    expect(JOURNEY_FLAGS).toHaveLength(8);
    expect(new Set(JOURNEY_FLAGS).size).toBe(8);
    for (const flag of JOURNEY_FLAGS) expect(featureEnabled(undefined, flag)).toBe(false);
    expect(featureEnabled({ CAREER_CATALOG_PUBLIC_ENABLED: 'true' }, 'CAREER_CATALOG_PUBLIC_ENABLED')).toBe(true);
  });

  it('requires OAuth, active Direct entitlement and active 30/90 plan for private modules', () => {
    expect(journeyAccessPolicy({ flag: true, userId: null, direct: false, planDays: 0 }).code).toBe('AUTH_REQUIRED');
    expect(journeyAccessPolicy({ flag: true, userId: 'u1', direct: false, planDays: 30 }).code).toBe('FEATURE_NOT_INCLUDED');
    expect(journeyAccessPolicy({ flag: true, userId: 'u1', direct: true, planDays: 0 }).code).toBe('ACTIVE_PLAN_REQUIRED');
    expect(journeyAccessPolicy({ flag: true, userId: 'u1', direct: true, planDays: 90 })).toEqual({ allowed: true, code: 'ALLOWED' });
    expect(journeyAccessPolicy({ flag: false, userId: 'u1', direct: true, planDays: 90 }).code).toBe('FEATURE_DISABLED');
  });

  it('masks owner mismatch as 404', () => {
    expect(() => assertOwner('u1', 'u2')).toThrowError(JourneyError);
    try { assertOwner('u1', 'u2'); } catch (error) { expect((error as JourneyError).status).toBe(404); }
  });

  it('enforces same-origin JSON writes and idempotency', () => {
    const request = new Request('https://aicareertest.work/v1/resume-projects', {
      method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json', 'idempotency-key': 'request-123' }, body: '{}',
    });
    expect(() => assertJourneyMutation(request)).toThrowError(/CSRF_REJECTED/);
  });

  it('uses 30d private, 7d export and 15m handle deadlines', () => {
    const at = new Date('2026-07-29T00:00:00.000Z');
    expect(retentionDeadlines(at)).toEqual({
      privateDeleteAt: '2026-08-28T00:00:00.000Z',
      exportDeleteAt: '2026-08-05T00:00:00.000Z',
      downloadExpiresAt: '2026-07-29T00:15:00.000Z',
    });
  });

  it('stores money as ISO currency plus integer minor units', () => {
    expect(normalizeMoney('usd', 125000)).toEqual({ currency: 'USD', minorUnits: 125000 });
    expect(() => normalizeMoney('US', 1)).toThrowError(/INVALID_CURRENCY/);
    expect(() => normalizeMoney('USD', 1.5)).toThrowError(/INVALID_MINOR_UNITS/);
  });

  it('limits Batch3 action links to private interview practice references and short labels', () => {
    expect(validateJourneyLink({ sourceType: 'private_interview_practice', sourceId: 'practice_1', growthPlanId: 'p1', growthActionId: 'a1', label: '  Rehearse STAR answer  ' })).toEqual({
      sourceType: 'private_interview_practice', sourceId: 'practice_1', growthPlanId: 'p1', growthActionId: 'a1', label: 'Rehearse STAR answer',
    });
    expect(() => validateJourneyLink({ sourceType: 'resume', sourceId: 'r1', growthPlanId: 'p1', growthActionId: 'a1', label: 'Update summary' })).toThrowError(/INVALID_LINK/);
    expect(() => validateJourneyLink({ sourceType: 'private_interview_practice', sourceId: 'practice_1', growthPlanId: 'p1', growthActionId: 'a1', label: 'x'.repeat(121) })).toThrowError(/INVALID_LINK_LABEL/);
  });

  it('allows only opaque audit fields', () => {
    expect(safeAuditEvent({ resourceId: 'resume_1', event: 'version_created', status: 'success', latencyMs: 10, hash: 'abc' })).toEqual({ resourceId: 'resume_1', event: 'version_created', status: 'success', latencyMs: 10, hash: 'abc' });
    expect(() => safeAuditEvent({ resourceId: 'r1', event: 'x', status: 'ok', resumeText: 'private' } as never)).toThrowError(/SENSITIVE_AUDIT_FIELD/);
  });
});
