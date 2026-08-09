import { buildCoachValuePlan } from './coach-value-plan';

export type GrowthCadence = 'balanced' | 'focused';
export type GrowthPlanStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived_readonly' | 'revoked_locked' | 'deletion_requested' | 'deleted';
export type GrowthItemStatus = 'not_started' | 'in_progress' | 'done' | 'skipped';

export interface GrowthPlanInput {
  targetCareerId: string;
  durationDays: 30 | 90;
  cadence: GrowthCadence;
  timezone: string;
  source?: 'coach';
  assessmentId?: string;
}

export interface GrowthTemplateItem {
  sequence: number;
  phase: 'orient' | 'prepare' | 'practice' | 'apply' | 'review';
  title: string;
  rationaleCode: string;
  dueDayOffset: number;
  status: 'not_started';
  planVersion: 1;
}

function contractError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

function isIanaTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeGrowthPlanInput(value: unknown): GrowthPlanInput {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const targetCareerId = typeof input.targetCareerId === 'string' ? input.targetCareerId.trim().toLowerCase() : '';
  const durationDays = Number(input.durationDays);
  const cadence = input.cadence;
  const timezone = typeof input.timezone === 'string' ? input.timezone.trim() : '';
  const source = input.source === 'coach' ? 'coach' : undefined;
  const assessmentId = typeof input.assessmentId === 'string' ? input.assessmentId.trim() : undefined;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(targetCareerId) || targetCareerId.length > 80 || ![30, 90].includes(durationDays) || !['balanced', 'focused'].includes(String(cadence)) || !isIanaTimezone(timezone)
    || (source === 'coach' && (!assessmentId || !/^[A-Za-z0-9_-]{8,120}$/.test(assessmentId) || durationDays !== 30))) {
    throw contractError('INVALID_PLAN_INPUT');
  }
  return { targetCareerId, durationDays: durationDays as 30 | 90, cadence: cadence as GrowthCadence, timezone, ...(source ? { source, assessmentId } : {}) };
}

const baseTasks: Array<Omit<GrowthTemplateItem, 'sequence' | 'dueDayOffset' | 'status' | 'planVersion'>> = [
  { phase: 'orient', title: 'Define what good progress looks like', rationaleCode: 'define_outcome' },
  { phase: 'orient', title: 'Map your strongest transferable evidence', rationaleCode: 'map_evidence' },
  { phase: 'prepare', title: 'Study one current role description', rationaleCode: 'study_role' },
  { phase: 'prepare', title: 'Choose one skill gap to close', rationaleCode: 'choose_gap' },
  { phase: 'practice', title: 'Draft a concise career story', rationaleCode: 'career_story' },
  { phase: 'practice', title: 'Practice one structured interview answer', rationaleCode: 'interview_practice' },
  { phase: 'apply', title: 'Tailor one application asset', rationaleCode: 'tailor_asset' },
  { phase: 'apply', title: 'Complete one targeted outreach', rationaleCode: 'targeted_outreach' },
  { phase: 'apply', title: 'Apply to one well-matched opportunity', rationaleCode: 'quality_application' },
  { phase: 'review', title: 'Review evidence from your actions', rationaleCode: 'review_evidence' },
  { phase: 'review', title: 'Adjust the next action based on evidence', rationaleCode: 'adjust_plan' },
  { phase: 'review', title: 'Record your final plan reflection', rationaleCode: 'final_review' },
];

export function buildGrowthPlanTemplate(input: GrowthPlanInput): GrowthTemplateItem[] {
  if (input.durationDays === 30 && input.source === 'coach') {
    const tasks = buildCoachValuePlan(input.targetCareerId).weeks.flatMap((week) => week.tasks);
    const phases: GrowthTemplateItem['phase'][] = ['orient', 'orient', 'prepare', 'practice', 'practice', 'apply', 'apply', 'review'];
    return tasks.map((task, index) => ({
      sequence: index + 1,
      phase: phases[index],
      title: task.title,
      rationaleCode: `coach_route_${index + 1}`,
      dueDayOffset: Math.min(29, Number(task.day.replace(/\D/g, '')) || index + 1),
      status: 'not_started',
      planVersion: 1,
    }));
  }
  const count = input.durationDays === 90 ? 12 : 6;
  return baseTasks.slice(0, count).map((task, index) => ({
    ...task,
    sequence: index + 1,
    dueDayOffset: Math.min(input.durationDays - 1, Math.max(1, Math.round(((index + 1) * (input.durationDays - 1)) / count))),
    status: 'not_started',
    planVersion: 1,
  }));
}

const terminalItems: GrowthItemStatus[] = ['done', 'skipped'];
export function validateReopenTransition(current: GrowthItemStatus): { status: 'in_progress' } {
  if (!terminalItems.includes(current)) throw contractError('ACTION_NOT_CLOSED');
  return { status: 'in_progress' };
}
export function validateItemTransition(current: GrowthItemStatus, change: { status?: unknown }, currentLocalDate: string): { status: GrowthItemStatus } {
  void currentLocalDate;
  const status = String(change.status || '') as GrowthItemStatus;
  if (!['not_started', 'in_progress', 'done', 'skipped'].includes(status) || (terminalItems.includes(current) && status !== current)) throw contractError('INVALID_ITEM_TRANSITION');
  return { status };
}

const planTransitions: Partial<Record<GrowthPlanStatus, GrowthPlanStatus[]>> = {
  draft: ['active', 'deleted'],
  active: ['paused', 'completed'],
  paused: ['active', 'completed'],
};
export function validatePlanTransition(current: GrowthPlanStatus, next: GrowthPlanStatus): GrowthPlanStatus {
  if (!planTransitions[current]?.includes(next)) throw contractError(['completed', 'archived_readonly', 'revoked_locked', 'deletion_requested', 'deleted'].includes(current) ? 'PLAN_READONLY' : 'INVALID_PLAN_TRANSITION');
  return next;
}

export function calculateGrowthMetrics(items: Array<{ status: GrowthItemStatus; dueLocalDate: string }>, asOfLocalDate: string, activeDays: number, eligibleMomentumDays: number) {
  const eligible = items.filter((item) => item.dueLocalDate <= asOfLocalDate);
  const completedItems = eligible.filter((item) => item.status === 'done').length;
  return {
    actionProgress: eligible.length ? Math.round((completedItems / eligible.length) * 100) : 0,
    eligibleItems: eligible.length,
    completedItems,
    momentum: eligibleMomentumDays ? Math.round((activeDays / eligibleMomentumDays) * 100) : 0,
    activeDays,
    eligibleMomentumDays,
  };
}

export interface SafeShareSnapshot {
  displayNameMode: 'anonymous';
  planDuration: 30 | 90;
  achievementCode?: 'first_checkin' | 'first_week_review' | 'plan_30_complete' | 'plan_90_complete';
  completionBand?: 'started' | 'building' | 'steady' | 'complete';
}
const shareAchievementCodes = ['first_checkin', 'first_week_review', 'plan_30_complete', 'plan_90_complete'] as const;
const shareCompletionBands = ['started', 'building', 'steady', 'complete'] as const;

function normalizeSafeShareSnapshot(input: Record<string, unknown>): SafeShareSnapshot {
  const displayNameMode = input.displayNameMode;
  const planDuration = Number(input.planDuration);
  const achievementCode = input.achievementCode;
  const completionBand = input.completionBand;
  if (displayNameMode !== 'anonymous' || ![30, 90].includes(planDuration)) throw contractError('UNSAFE_SHARE_FIELD');
  if (achievementCode !== undefined && !shareAchievementCodes.includes(String(achievementCode) as typeof shareAchievementCodes[number])) throw contractError('UNSAFE_SHARE_FIELD');
  if (completionBand !== undefined && !shareCompletionBands.includes(String(completionBand) as typeof shareCompletionBands[number])) throw contractError('UNSAFE_SHARE_FIELD');
  if ((achievementCode === undefined) === (completionBand === undefined)) throw contractError('UNSAFE_SHARE_FIELD');
  return {
    displayNameMode,
    planDuration: planDuration as 30 | 90,
    ...(achievementCode ? { achievementCode: achievementCode as SafeShareSnapshot['achievementCode'] } : {}),
    ...(completionBand ? { completionBand: completionBand as SafeShareSnapshot['completionBand'] } : {}),
  };
}

export function safeShareSnapshot(value: unknown): SafeShareSnapshot {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const keys = ['displayNameMode', 'planDuration', 'achievementCode', 'completionBand'];
  if (Object.keys(input).some((key) => !keys.includes(key))) throw contractError('UNSAFE_SHARE_FIELD');
  return normalizeSafeShareSnapshot(input);
}

// Read legacy v1 rows defensively without ever returning retired or private fields.
export function storedSafeShareSnapshot(value: unknown): SafeShareSnapshot {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const achievementCode = input.achievementCode;
  const completionBand = input.completionBand ?? (typeof input.actionPhase === 'string' ? 'started' : undefined);
  return normalizeSafeShareSnapshot({
    displayNameMode: input.displayNameMode,
    planDuration: input.planDuration,
    ...(achievementCode !== undefined ? { achievementCode } : { completionBand }),
  });
}
