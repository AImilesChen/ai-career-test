import { describe, expect, it } from 'vitest';
import { fallbackReportActivation, growthPlanSourceOrder } from '@/lib/server/growth';

describe('growth plan source order provenance', () => {
  it('anchors an add-on growth plan to the report family base while keeping standalone plans on their own order', () => {
    expect(growthPlanSourceOrder({ id: 'addon-1', plan: 'report_to_resume_addon', original_order_id: 'report-1' })).toBe('report-1');
    expect(growthPlanSourceOrder({ id: 'resume-1', plan: 'resume', original_order_id: null })).toBe('resume-1');
  });

  it('fails closed when an add-on has no report-family base', () => {
    expect(() => growthPlanSourceOrder({ id: 'addon-orphan', plan: 'report_to_resume_addon', original_order_id: null }))
      .toThrowError(expect.objectContaining({ code: 'GROWTH_ENTITLEMENT_INCONSISTENT', status: 409 }));
  });

  it('creates a 30-day report-family fallback activation for direct add-on activation', () => {
    const activation = fallbackReportActivation(
      { id: 'addon-1', plan: 'report_to_resume_addon', original_order_id: 'report-1' },
      {
        user_id: 'user-1', source_order_id: 'addon-1', original_order_id: 'report-1', source_assessment_id: 'assessment-1',
        source_snapshot_json: '{}', duration_days: 90, timezone: 'UTC', start_local_date: '2026-08-04',
        expires_local_date: '2026-11-02', expiry_at: '2026-11-02T00:00:00.000Z', delete_at: '2026-11-16T00:00:00.000Z',
        activated_at: '2026-08-04T00:00:00.000Z', plan: 'report_to_resume_addon',
      },
    );
    expect(activation).toMatchObject({
      source_order_id: 'report-1', original_order_id: null, duration_days: 30, plan: 'report',
      start_local_date: '2026-08-04', expires_local_date: '2026-09-03', expiry_at: '2026-09-03T00:00:00.000Z',
    });
  });
});
