import type { Session } from '@/lib/api';

export type WorkspaceResource = {
  orderId: string;
  assessmentId: string;
  plan: string;
  status: string;
  entitlement: string;
  fileExpiresAt?: string | null;
  refundStatus?: string;
  reportStatus: string | null;
  fulfilledAt: string | null;
  createdAt: string;
  amount?: number;
  currency?: string;
  originalOrderId?: string | null;
};

export type ResumePackState = NonNullable<Session['access']>['resumeDirectionPack'];
export type CapabilityState = 'available' | 'locked';
export type GrowthState = 'active' | 'activation_required' | 'preview' | 'expired';

export type WorkspaceStatusModel = {
  resumePack: ResumePackState;
  reports: { visible: WorkspaceResource[]; active: WorkspaceResource[] };
  growth: { state: GrowthState; resources: WorkspaceResource[] };
  coach: { state: CapabilityState; resources: WorkspaceResource[] };
  jobFeed: { state: CapabilityState; resources: WorkspaceResource[] };
};

const planPriority: Record<string, number> = { report: 3, resume: 2, report_to_resume_addon: 1 };

function isActive(resource: WorkspaceResource): boolean {
  return !!resource.assessmentId && resource.status === 'fulfilled' && resource.entitlement === 'active';
}

function uniqueAssessments(resources: WorkspaceResource[]): WorkspaceResource[] {
  const byAssessment = new Map<string, WorkspaceResource>();
  for (const resource of resources) {
    const current = byAssessment.get(resource.assessmentId);
    const priority = planPriority[resource.plan] ?? 0;
    const currentPriority = current ? planPriority[current.plan] ?? 0 : -1;
    if (!current || priority > currentPriority || (priority === currentPriority && resource.createdAt > current.createdAt)) {
      byAssessment.set(resource.assessmentId, resource);
    }
  }
  return [...byAssessment.values()];
}

export function deriveWorkspaceStatusModel(
  sessionResumePack: ResumePackState | undefined,
  resources: WorkspaceResource[],
  verifiedGrowth?: string,
): WorkspaceStatusModel {
  const resumePack = sessionResumePack ?? 'required';
  const visibleReports = resources.filter((resource) => (resource.plan === 'report' || resource.plan === 'resume') && resource.status !== 'refunded' && resource.entitlement !== 'revoked');
  const activeReports = visibleReports.filter(isActive);
  const activeJourneyResources = uniqueAssessments(activeReports);
  const growthState: GrowthState = verifiedGrowth === 'expired' ? 'expired'
    : verifiedGrowth === 'needs_prerequisite' ? 'activation_required'
    : verifiedGrowth === 'in_progress' || verifiedGrowth === 'available' ? 'active'
    : verifiedGrowth ? 'preview'
    : resumePack === 'activation_required'
    ? 'activation_required'
    : activeReports.length || resumePack === 'active'
      ? 'active'
      : 'preview';

  return {
    resumePack,
    reports: { visible: visibleReports, active: activeReports },
    growth: { state: growthState, resources: activeJourneyResources },
    coach: { state: activeReports.length ? 'available' : 'locked', resources: uniqueAssessments(activeReports) },
    jobFeed: { state: activeJourneyResources.length ? 'available' : 'locked', resources: activeJourneyResources },
  };
}
