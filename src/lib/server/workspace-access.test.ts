import { describe, expect, it } from 'vitest';
import { deriveWorkspaceAccess, type WorkspaceAccessRow } from './workspace-access';

const now = new Date('2026-08-03T12:00:00.000Z');

function row(overrides: Partial<WorkspaceAccessRow> = {}): WorkspaceAccessRow {
  return {
    order_id: 'addon-1', user_id: 'user-1', assessment_id: 'assessment-1', plan: 'report_to_resume_addon',
    order_status: 'fulfilled', entitlement: 'active', original_order_id: 'report-1', created_at: '2026-08-01T00:00:00.000Z',
    base_order_id: 'report-1', base_plan: 'report', base_user_id: 'user-1', base_assessment_id: 'assessment-1', base_status: 'fulfilled', base_entitlement: 'active',
    activation_id: 'activation-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_local_date: '2026-10-30', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
    growth_plan_id: 'growth-1', growth_status: 'active', growth_expires_local_date: '2026-10-30', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
    report_status: 'ready', resume_versions: 1, cover_letters: 0, interview_practices: 0, mock_interviews: 0, negotiation_cases: 0,
    coach_used: 1, coach_reserved: 0,
    ...overrides,
  };
}

describe('deriveWorkspaceAccess', () => {
  it('returns one server-owned entitlement contract and nine-state capability map for a valid addon family', () => {
    const result = deriveWorkspaceAccess([row()], now);
    expect(result).toMatchObject({
      access: 'active', product: 'resume_direction_pack', sourceOrderId: 'report-1', upgradeOrderId: 'addon-1', assessmentId: 'assessment-1',
      activatedAt: '2026-08-01T00:00:00.000Z', expiresAt: '2026-10-30T00:00:00.000Z', reasonCode: 'ACTIVE',
      capabilities: {
        fullReport: { state: 'available' }, resumeBuilder: { state: 'in_progress' }, coverLetterBuilder: { state: 'empty' },
        interviewPractice: { state: 'empty' }, textMockInterview: { state: 'empty' }, negotiationPlanner: { state: 'empty' },
        careerGrowth: { state: 'in_progress' }, careerCoach: { state: 'available', used: 1, limit: 5 }, jobFeed: { state: 'available' },
      },
    });
  });

  it('gives a direct Resume Direction Pack the same inherited report, coach, and job-feed capabilities as an upgraded report', () => {
    const direct = deriveWorkspaceAccess([row({
      order_id: 'resume-1', plan: 'resume', original_order_id: null,
      base_order_id: null, base_plan: null, base_user_id: null, base_assessment_id: null, base_status: null, base_entitlement: null,
    })], now);
    const upgraded = deriveWorkspaceAccess([row()], now);
    expect(direct.capabilities.fullReport).toEqual(upgraded.capabilities.fullReport);
    expect(direct.capabilities.careerCoach).toEqual(upgraded.capabilities.careerCoach);
    expect(direct.capabilities.jobFeed).toEqual(upgraded.capabilities.jobFeed);
    expect(direct).toMatchObject({ product: 'resume_direction_pack', sourceOrderId: 'resume-1', upgradeOrderId: null });
  });

  it('fails closed on cross-user, cross-assessment, inactive or inconsistent addon families', () => {
    for (const invalid of [
      row({ base_user_id: 'other-user' }), row({ base_assessment_id: 'other-assessment' }),
      row({ base_plan: 'resume' }), row({ base_entitlement: 'revoked' }), row({ growth_days: 30 }),
      row({ growth_expires_local_date: '2026-10-29' }), row({ growth_expires_at: '2026-08-31T00:00:00.000Z' }),
    ]) {
      const result = deriveWorkspaceAccess([invalid], now);
      expect(result.access).toBe('locked');
      expect(result.reasonCode).toBe('ENTITLEMENT_INCONSISTENT');
      expect(result.capabilities.resumeBuilder.state).toBe('temporarily_unavailable');
    }
  });

  it('does not fall back to an older valid pack when the newest active pack is inconsistent', () => {
    const olderValid = row({ order_id: 'addon-old', created_at: '2026-07-01T00:00:00.000Z' });
    const newestInvalid = row({ order_id: 'addon-new', created_at: '2026-08-02T00:00:00.000Z', base_assessment_id: 'other-assessment' });
    const result = deriveWorkspaceAccess([olderValid, newestInvalid], now);
    expect(result).toMatchObject({ access: 'locked', reasonCode: 'ENTITLEMENT_INCONSISTENT', upgradeOrderId: 'addon-new' });
    expect(result.capabilities.resumeBuilder.state).toBe('temporarily_unavailable');
  });

  it('requires activation for a valid paid entitlement without an activation and marks Cover Letter prerequisite explicitly', () => {
    const result = deriveWorkspaceAccess([row({ activation_id: null, activation_status: null, activated_at: null, activation_expires_local_date: null, activation_expires_at: null, activation_days: null, growth_plan_id: null, growth_status: null, growth_expires_local_date: null, growth_expires_at: null, growth_days: null, resume_versions: 0 })], now);
    expect(result).toMatchObject({ access: 'activation_required', reasonCode: 'ACTIVATION_REQUIRED' });
    expect(result.capabilities.resumeBuilder.state).toBe('needs_prerequisite');
    expect(result.capabilities.coverLetterBuilder).toMatchObject({ state: 'needs_prerequisite', prerequisite: 'Activate Resume Direction Pack and create a resume version' });
  });

  it('distinguishes expired and refunded access and never opens private tools', () => {
    expect(deriveWorkspaceAccess([row({ activation_expires_at: '2026-08-02T00:00:00.000Z', growth_expires_at: '2026-08-02T00:00:00.000Z' })], now).capabilities.resumeBuilder.state).toBe('expired');
    const refunded = deriveWorkspaceAccess([row({ order_status: 'refunded', entitlement: 'revoked', activation_status: 'revoked', growth_status: 'locked' })], now);
    expect(refunded.reasonCode).toBe('REFUNDED');
    expect(refunded.capabilities.resumeBuilder.state).toBe('refunded');
  });

  it('keeps the active base Career Report visible when only its add-on is refunded', () => {
    const refundedAddon = row({ order_status: 'refunded', entitlement: 'revoked', activation_status: 'revoked', growth_status: 'locked' });
    const activeReport = row({
      order_id: 'report-1', plan: 'report', original_order_id: null, created_at: '2026-07-31T00:00:00.000Z',
      order_status: 'fulfilled', entitlement: 'active', report_status: 'ready',
    });
    const result = deriveWorkspaceAccess([refundedAddon, activeReport], now);
    expect(result).toMatchObject({ product: 'career_report', sourceOrderId: 'report-1', reasonCode: 'REPORT_ACTIVE' });
    expect(result.capabilities.fullReport.state).toBe('available');
    expect(result.capabilities.jobFeed.state).toBe('available');
  });

  it('marks coach quota exhausted at five used or reserved sessions', () => {
    const result = deriveWorkspaceAccess([row({ coach_used: 4, coach_reserved: 1 })], now);
    expect(result.capabilities.careerCoach).toMatchObject({ state: 'quota_exhausted', used: 5, limit: 5 });
  });
});
