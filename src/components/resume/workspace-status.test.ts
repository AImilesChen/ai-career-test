import { describe, expect, it } from 'vitest';
import { deriveWorkspaceStatusModel, type WorkspaceResource } from './workspace-status';

function resource(overrides: Partial<WorkspaceResource> = {}): WorkspaceResource {
  return {
    orderId: 'order-1',
    assessmentId: 'assessment-1',
    plan: 'report',
    status: 'fulfilled',
    entitlement: 'active',
    reportStatus: 'ready',
    fulfilledAt: '2026-08-03T00:00:00.000Z',
    createdAt: '2026-08-03T00:00:00.000Z',
    ...overrides,
  };
}

describe('unified Workspace status model', () => {
  it('uses an active report consistently for reports, Growth, Coach, and Job Feed', () => {
    const model = deriveWorkspaceStatusModel('required', [resource()]);

    expect(model.reports.active).toHaveLength(1);
    expect(model.growth.state).toBe('active');
    expect(model.coach.state).toBe('available');
    expect(model.jobFeed.state).toBe('available');
    expect(model.jobFeed.resources.map((item) => item.assessmentId)).toEqual(['assessment-1']);
  });

  it('shows the report, Coach, Growth, and Job Feed inherited by a direct Resume Direction Pack', () => {
    const model = deriveWorkspaceStatusModel('active', [resource({ plan: 'resume' })]);

    expect(model.reports.visible).toHaveLength(1);
    expect(model.resumePack).toBe('active');
    expect(model.growth.state).toBe('active');
    expect(model.coach.state).toBe('available');
    expect(model.jobFeed.state).toBe('available');
  });

  it('shows activation required consistently without claiming Growth is already active', () => {
    const model = deriveWorkspaceStatusModel('activation_required', [resource({ plan: 'report_to_resume_addon', reportStatus: null })]);

    expect(model.resumePack).toBe('activation_required');
    expect(model.growth.state).toBe('activation_required');
    expect(model.coach.state).toBe('locked');
    expect(model.jobFeed.state).toBe('locked'); // An upgrade alone grants no base product.
  });

  it('does not reopen a spent plan just because the report is active', () => {
    const model = deriveWorkspaceStatusModel('required', [resource({ plan: 'report' })], 'expired');
    expect(model.growth.state).toBe('expired');
    expect(model.jobFeed.state).toBe('available');
  });

  it('fails closed when no verified resource or session state exists', () => {
    const model = deriveWorkspaceStatusModel(undefined, []);

    expect(model.resumePack).toBe('required');
    expect(model.growth.state).toBe('preview');
    expect(model.coach.state).toBe('locked');
    expect(model.jobFeed.state).toBe('locked');
  });

  it('deduplicates assessment access and prefers the report as the durable route source', () => {
    const model = deriveWorkspaceStatusModel('active', [
      resource({ orderId: 'addon-1', plan: 'report_to_resume_addon', originalOrderId: 'report-1' }),
      resource({ orderId: 'resume-1', plan: 'resume' }),
      resource({ orderId: 'report-1', plan: 'report' }),
      resource({ orderId: 'report-newer', plan: 'report', createdAt: '2026-08-04T00:00:00.000Z' }),
    ]);

    expect(model.jobFeed.resources).toHaveLength(1);
    expect(model.jobFeed.resources[0]?.plan).toBe('report');
    expect(model.jobFeed.resources[0]?.orderId).toBe('report-newer');
    expect(model.coach.resources).toHaveLength(1);
    expect(model.coach.resources[0]?.orderId).toBe('report-newer');
  });

  it('excludes refunded, revoked, failed, and unpaid resources from all available capabilities', () => {
    const model = deriveWorkspaceStatusModel('required', [
      resource({ orderId: 'refunded', status: 'refunded' }),
      resource({ orderId: 'revoked', entitlement: 'revoked' }),
      resource({ orderId: 'failed', status: 'failed' }),
      resource({ orderId: 'pending', status: 'pending' }),
    ]);

    expect(model.reports.active).toHaveLength(0);
    expect(model.growth.state).toBe('preview');
    expect(model.coach.state).toBe('locked');
    expect(model.jobFeed.state).toBe('locked');
  });
});
