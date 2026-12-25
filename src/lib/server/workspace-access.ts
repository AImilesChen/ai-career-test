export const capabilityStates = ['available', 'empty', 'needs_prerequisite', 'in_progress', 'quota_exhausted', 'temporarily_unavailable', 'expired', 'refunded', 'locked'] as const;
export type CapabilityState = typeof capabilityStates[number];
export type Capability = { state: CapabilityState; prerequisite?: string; used?: number; limit?: number };

export type WorkspaceAccessRow = {
  consumed?: number;
  ats_on_hold?: number;
  scans_left?: number | null; tailoring_left?: number; exports_left?: number;
  order_id: string; user_id: string; assessment_id: string; plan: 'report' | 'resume' | 'report_to_resume_addon';
  order_status: string; entitlement: string; original_order_id: string | null; created_at: string;
  base_order_id: string | null; base_plan: string | null; base_user_id: string | null; base_assessment_id: string | null; base_status: string | null; base_entitlement: string | null;
  activation_id: string | null; activation_status: string | null; activated_at: string | null; activation_expires_local_date: string | null; activation_expires_at: string | null; activation_days: number | null;
  growth_plan_id: string | null; growth_status: string | null; growth_expires_local_date: string | null; growth_expires_at: string | null; growth_days: number | null;
  report_status: string | null; resume_versions: number; cover_letters: number; interview_practices: number; mock_interviews: number; negotiation_cases: number;
  coach_used: number; coach_reserved: number;
};

export type WorkspaceCapabilities = {
  fullReport: Capability; resumeBuilder: Capability; coverLetterBuilder: Capability; interviewPractice: Capability;
  textMockInterview: Capability; negotiationPlanner: Capability; careerGrowth: Capability; careerCoach: Capability; jobFeed: Capability;
};

export type WorkspaceAccess = {
  access: 'active' | 'activation_required' | 'locked';
  product: 'resume_direction_pack' | 'career_report' | null;
  sourceOrderId: string | null; upgradeOrderId: string | null; assessmentId: string | null;
  activatedAt: string | null; expiresAt: string | null;
  capabilities: WorkspaceCapabilities;
  atsReviewRequired?: boolean;
  atsRemaining?: { scans: number; tailoring: number; exports: number };
  reasonCode: 'ACTIVE' | 'ACTIVATION_REQUIRED' | 'REPORT_ACTIVE' | 'ENTITLEMENT_REQUIRED' | 'ENTITLEMENT_INCONSISTENT' | 'EXPIRED' | 'REFUNDED';
};

function capability(state: CapabilityState, extra: Omit<Capability, 'state'> = {}): Capability { return { state, ...extra }; }
function privateCapabilities(state: CapabilityState, row?: WorkspaceAccessRow): WorkspaceCapabilities {
  const coachUsed = Math.max(0, Number(row?.coach_used || 0) + Number(row?.coach_reserved || 0));
  return {
    fullReport: capability(state), resumeBuilder: capability(state), coverLetterBuilder: capability(state), interviewPractice: capability(state),
    textMockInterview: capability(state), negotiationPlanner: capability(state), careerGrowth: capability(state),
    careerCoach: capability(state, { used: coachUsed, limit: 5 }), jobFeed: capability(state),
  };
}

function isOrderActive(row: WorkspaceAccessRow) { return row.order_status === 'fulfilled' && row.entitlement === 'active'; }
function validAddonFamily(row: WorkspaceAccessRow) {
  return row.plan !== 'report_to_resume_addon' || Boolean(
    row.original_order_id && row.base_order_id === row.original_order_id && row.base_plan === 'report' && row.base_user_id === row.user_id &&
    row.base_assessment_id === row.assessment_id && row.base_status === 'fulfilled' && row.base_entitlement === 'active',
  );
}
function consistentActivation(row: WorkspaceAccessRow) {
  if (!row.activation_id) return true;
  if (!row.activation_expires_at || !Number.isFinite(Date.parse(row.activation_expires_at))) return false;
  return row.activation_status === 'active' && row.activation_days === 90 && row.growth_plan_id && ['active','paused','completed','archived_readonly'].includes(row.growth_status || '') &&
    row.growth_days === 90 && row.activation_expires_local_date === row.growth_expires_local_date && row.activation_expires_at === row.growth_expires_at;
}
function isExpired(row: WorkspaceAccessRow, now: Date) {
  return Boolean(row.activation_expires_at && new Date(row.activation_expires_at).getTime() <= now.getTime());
}
function reportAvailable(row: WorkspaceAccessRow) {
  if (row.plan === 'report' || row.plan === 'resume') return isOrderActive(row) && row.report_status === 'ready';
  return row.base_status === 'fulfilled' && row.base_entitlement === 'active' && row.report_status === 'ready';
}

function inherited(row: WorkspaceAccessRow, state: CapabilityState) {
  const caps = privateCapabilities(state, row);
  caps.fullReport = capability(reportAvailable(row) ? 'available'
    : row.report_status === 'expired' ? 'expired'
    : ['failed','failed_final'].includes(row.report_status || '') ? 'temporarily_unavailable' : 'in_progress');
  const used = Math.max(0, Number(row.coach_used || 0) + Number(row.coach_reserved || 0));
  caps.careerCoach = capability(used >= 5 ? 'quota_exhausted' : 'available', { used, limit: 5 });
  caps.jobFeed = capability('available');
  return caps;
}

function elapsed(row: WorkspaceAccessRow, now: Date) {
  return Boolean(row.activation_id ? isExpired(row, now) : row.consumed);
}

export type WorkspaceAccessDb = {
  prepare(sql: string): { bind(...values: unknown[]): { all<T = WorkspaceAccessRow>(): Promise<{ results?: T[] }> } };
};

const resumePackAccessSql = `SELECT
  o.id AS order_id,o.user_id,o.assessment_id,o.plan,o.status AS order_status,o.entitlement,o.original_order_id,o.created_at,
  b.id AS base_order_id,b.plan AS base_plan,b.user_id AS base_user_id,b.assessment_id AS base_assessment_id,b.status AS base_status,b.entitlement AS base_entitlement,
  EXISTS(SELECT 1 FROM growth_entitlement_consumptions gc WHERE gc.user_id=o.user_id AND gc.source_order_id=o.id) AS consumed,
  ga.source_order_id AS activation_id,CASE WHEN ga.source_order_id IS NOT NULL THEN 'active' END AS activation_status,ga.activated_at,ga.expires_local_date AS activation_expires_local_date,ga.expiry_at AS activation_expires_at,ga.duration_days AS activation_days,
  gp.id AS growth_plan_id,gp.status AS growth_status,gp.expires_local_date AS growth_expires_local_date,gp.expiry_at AS growth_expires_at,gp.duration_days AS growth_days
FROM orders o
JOIN assessments a ON a.id=o.assessment_id AND a.user_id=o.user_id
LEFT JOIN orders b ON o.plan='report_to_resume_addon' AND b.id=o.original_order_id
LEFT JOIN growth_entitlement_activations ga ON ga.user_id=o.user_id AND ga.source_order_id=o.id AND ga.source_assessment_id=o.assessment_id
LEFT JOIN growth_action_plans gp ON gp.user_id=o.user_id AND gp.source_order_id=CASE WHEN o.plan='report_to_resume_addon' THEN o.original_order_id ELSE o.id END AND gp.source_assessment_id=o.assessment_id AND gp.status NOT IN ('deleted','deletion_requested')
WHERE o.user_id=? AND o.plan IN ('resume','report_to_resume_addon')
ORDER BY o.created_at DESC,o.id DESC`;

function completeRow(row: Partial<WorkspaceAccessRow>): WorkspaceAccessRow {
  return { report_status: null, resume_versions: 0, cover_letters: 0, interview_practices: 0, mock_interviews: 0, negotiation_cases: 0, coach_used: 0, coach_reserved: 0, ...row } as WorkspaceAccessRow;
}

export async function getResumePackWorkspaceAccess(db: WorkspaceAccessDb, userId: string, now = new Date()): Promise<WorkspaceAccess> {
  const result = await db.prepare(resumePackAccessSql).bind(userId).all<Partial<WorkspaceAccessRow>>();
  return deriveWorkspaceAccess((result.results || []).map(completeRow), now);
}

const workspaceAccessSql = `SELECT
  o.id AS order_id,o.user_id,o.assessment_id,o.plan,o.status AS order_status,o.entitlement,o.original_order_id,o.created_at,
  b.id AS base_order_id,b.plan AS base_plan,b.user_id AS base_user_id,b.assessment_id AS base_assessment_id,b.status AS base_status,b.entitlement AS base_entitlement,
  EXISTS(SELECT 1 FROM growth_entitlement_consumptions gc WHERE gc.user_id=o.user_id AND gc.source_order_id=o.id) AS consumed,
  ga.source_order_id AS activation_id,CASE WHEN ga.source_order_id IS NOT NULL THEN 'active' END AS activation_status,ga.activated_at,ga.expires_local_date AS activation_expires_local_date,ga.expiry_at AS activation_expires_at,ga.duration_days AS activation_days,
  gp.id AS growth_plan_id,gp.status AS growth_status,gp.expires_local_date AS growth_expires_local_date,gp.expiry_at AS growth_expires_at,gp.duration_days AS growth_days,
  (SELECT CASE WHEN r.message='report_retention_expired' THEN 'expired' ELSE r.status END FROM report_jobs r WHERE r.assessment_id=o.assessment_id AND r.order_id=COALESCE(o.original_order_id,o.id) ORDER BY r.updated_at DESC,r.id DESC LIMIT 1) AS report_status,
  (SELECT COUNT(*) FROM resume_versions_v2 rv JOIN resume_projects_v2 rp ON rp.id=rv.project_id WHERE rv.user_id=o.user_id AND rp.status NOT IN ('deleted','deletion_requested')) AS resume_versions,
  (SELECT COUNT(*) FROM cover_letter_projects cp WHERE cp.user_id=o.user_id AND cp.status NOT IN ('deleted','deletion_requested')) AS cover_letters,
  (SELECT COUNT(*) FROM private_interview_practices ip WHERE ip.user_id=o.user_id AND ip.status NOT IN ('deleted','deletion_requested')) AS interview_practices,
  (SELECT COUNT(*) FROM mock_interview_sessions mi WHERE mi.user_id=o.user_id AND mi.status NOT IN ('deleted','deletion_requested')) AS mock_interviews,
  (SELECT COUNT(*) FROM negotiation_cases nc WHERE nc.user_id=o.user_id AND nc.status NOT IN ('deleted','deletion_requested')) AS negotiation_cases,
  ledger.access_hold AS ats_on_hold,
  CASE WHEN ledger.entitlement_status='active' AND ledger.access_hold=0 THEN MAX(0,ledger.scan_cap-ledger.ats_scans_used) END AS scans_left,
  MAX(0,ledger.tailor_cap-ledger.tailoring_used) AS tailoring_left,
  MAX(0,ledger.export_cap-ledger.exports_used) AS exports_left,
  COALESCE((SELECT cl.used_count FROM coach_ledgers cl WHERE cl.user_id=o.user_id AND cl.assessment_id=o.assessment_id),0) AS coach_used,
  COALESCE((SELECT cl.reserved_count FROM coach_ledgers cl WHERE cl.user_id=o.user_id AND cl.assessment_id=o.assessment_id),0) AS coach_reserved
FROM orders o
JOIN assessments a ON a.id=o.assessment_id AND a.user_id=o.user_id
LEFT JOIN resume_usage_ledger ledger ON ledger.subject_key='user:'||o.user_id
LEFT JOIN orders b ON o.plan='report_to_resume_addon' AND b.id=o.original_order_id
LEFT JOIN growth_entitlement_activations ga ON ga.user_id=o.user_id AND ga.source_order_id=o.id AND ga.source_assessment_id=o.assessment_id
LEFT JOIN growth_action_plans gp ON gp.user_id=o.user_id AND gp.source_order_id=CASE WHEN o.plan='report_to_resume_addon' THEN o.original_order_id ELSE o.id END AND gp.source_assessment_id=o.assessment_id AND gp.status NOT IN ('deleted','deletion_requested')
WHERE o.user_id=? AND o.plan IN ('report','resume','report_to_resume_addon')
ORDER BY o.created_at DESC,o.id DESC`;

export async function getWorkspaceAccess(db: WorkspaceAccessDb, userId: string, now = new Date()): Promise<WorkspaceAccess> {
  const result = await db.prepare(workspaceAccessSql).bind(userId).all<WorkspaceAccessRow>();
  const rows = result.results || [];
  const access = deriveWorkspaceAccess(rows, now);
  const ledger = rows.find(r => r.scans_left != null && isOrderActive(r) && r.plan !== 'report' && validAddonFamily(r));
  if (rows.some(r => r.ats_on_hold === 1)) access.atsReviewRequired = true;
  if (ledger) access.atsRemaining = { scans: Number(ledger.scans_left), tailoring: Number(ledger.tailoring_left), exports: Number(ledger.exports_left) };
  return access;
}

const locked = (): WorkspaceAccess => ({
  access: 'locked', product: null, sourceOrderId: null, upgradeOrderId: null, assessmentId: null, activatedAt: null, expiresAt: null,
  capabilities: privateCapabilities('locked'), reasonCode: 'ENTITLEMENT_REQUIRED',
});

export function deriveWorkspaceAccess(rows: WorkspaceAccessRow[], now = new Date()): WorkspaceAccess {
  if (!rows.length) return locked();
  const ordered = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const resumeRows = ordered.filter((row) => row.plan === 'resume' || row.plan === 'report_to_resume_addon');
  // A later unactivated or spent purchase must not displace an existing valid plan.
  // Keep the newest inconsistent order fail-closed rather than borrowing a different family.
  const candidates = resumeRows.filter(isOrderActive);
  const newest = candidates[0];
  const usable = candidates.filter(r => validAddonFamily(r) && !elapsed(r, now) && consistentActivation(r));
  const currentActive = newest && (!validAddonFamily(newest) || !consistentActivation(newest))
    ? newest : usable.find(r => r.activation_id && r.growth_status === 'active') || usable.find(r => !r.activation_id) || newest;
  const invalid = currentActive && (!validAddonFamily(currentActive) || (currentActive.activation_id && !consistentActivation(currentActive)))
    ? currentActive : undefined;
  const refunded = resumeRows.find((row) => row.order_status === 'refunded' || row.entitlement === 'revoked');
  const active = currentActive && validAddonFamily(currentActive) ? currentActive : undefined;
  const report = ordered.find((row) => row.plan === 'report' && isOrderActive(row));

  if (invalid) {
    return { ...locked(), product: 'resume_direction_pack', sourceOrderId: invalid.original_order_id || invalid.order_id, upgradeOrderId: invalid.plan === 'report_to_resume_addon' ? invalid.order_id : null, assessmentId: invalid.assessment_id, capabilities: privateCapabilities('temporarily_unavailable', invalid), reasonCode: 'ENTITLEMENT_INCONSISTENT' };
  }

  if (active) {
    const sourceOrderId = active.plan === 'report_to_resume_addon' ? active.base_order_id : active.order_id;
    const upgradeOrderId = active.plan === 'report_to_resume_addon' ? active.order_id : null;
    const base = {
      product: 'resume_direction_pack' as const, sourceOrderId, upgradeOrderId, assessmentId: active.assessment_id,
      activatedAt: active.activated_at, expiresAt: active.activation_expires_at,
    };
    if (elapsed(active, now)) {
      return { access: 'locked', ...base, capabilities: inherited(active, 'expired'), reasonCode: 'EXPIRED' };
    }
    if (active.activation_id && (!consistentActivation(active) || active.growth_status !== 'active')) {
      return { access: 'locked', ...base, capabilities: privateCapabilities('locked', active), reasonCode: 'ENTITLEMENT_INCONSISTENT' };
    }
    if (!active.activation_id) {
      const capabilities = inherited(active, 'needs_prerequisite');
      capabilities.coverLetterBuilder = capability('needs_prerequisite', { prerequisite: 'Activate Resume Direction Pack and create a resume version' });
      return { access: 'activation_required', ...base, capabilities, reasonCode: 'ACTIVATION_REQUIRED' };
    }
    const capabilities = inherited(active, 'available');
    capabilities.resumeBuilder = capability(Number(active.resume_versions) > 0 ? 'in_progress' : 'empty');
    capabilities.coverLetterBuilder = Number(active.resume_versions) > 0
      ? capability(Number(active.cover_letters) > 0 ? 'in_progress' : 'empty') : capability('needs_prerequisite', { prerequisite: 'Create and save a resume version first' });
    capabilities.interviewPractice = capability(Number(active.interview_practices) > 0 ? 'in_progress' : 'empty');
    capabilities.textMockInterview = capability(Number(active.mock_interviews) > 0 ? 'in_progress' : 'empty');
    capabilities.negotiationPlanner = capability(Number(active.negotiation_cases) > 0 ? 'in_progress' : 'empty');
    capabilities.careerGrowth = capability('in_progress');
    return { access: 'active', ...base, capabilities, reasonCode: 'ACTIVE' };
  }

  if (report) {
    const capabilities = inherited(report, 'locked');
    capabilities.careerGrowth = capability(elapsed(report, now) ? 'expired'
      : !report.activation_id ? 'needs_prerequisite'
      : report.growth_plan_id ? 'in_progress' : 'temporarily_unavailable');
    return { access: 'locked', product: 'career_report', sourceOrderId: report.order_id, upgradeOrderId: null, assessmentId: report.assessment_id, activatedAt: report.activated_at, expiresAt: report.activation_expires_at, capabilities, reasonCode: 'REPORT_ACTIVE' };
  }
  if (refunded) {
    return { access: 'locked', product: 'resume_direction_pack', sourceOrderId: refunded.original_order_id || refunded.order_id, upgradeOrderId: refunded.plan === 'report_to_resume_addon' ? refunded.order_id : null, assessmentId: refunded.assessment_id, activatedAt: refunded.activated_at, expiresAt: refunded.activation_expires_at, capabilities: privateCapabilities('refunded', refunded), reasonCode: 'REFUNDED' };
  }
  return locked();
}
