import { describe, expect, it } from 'vitest';
import {
  buildGrowthPlanTemplate,
  calculateGrowthMetrics,
  validateReopenTransition,
  normalizeGrowthPlanInput,
  safeShareSnapshot,
  storedSafeShareSnapshot,
  validateItemTransition,
  validatePlanTransition,
} from '@/lib/growth-contract';
import { buildCoachValuePlan } from '@/lib/coach-value-plan';

describe('growth plan contract', () => {
  it('normalizes supported 30 and 90 day plan inputs with an IANA timezone', () => {
    expect(normalizeGrowthPlanInput({ targetCareerId: 'software-engineer', durationDays: 30, cadence: 'balanced', timezone: 'America/New_York' }))
      .toEqual({ targetCareerId: 'software-engineer', durationDays: 30, cadence: 'balanced', timezone: 'America/New_York' });
    expect(normalizeGrowthPlanInput({ targetCareerId: 'product-manager', durationDays: 90, cadence: 'focused', timezone: 'Europe/London' }).durationDays).toBe(90);
  });

  it('rejects unsupported durations, cadence, timezone, and unsafe career ids', () => {
    expect(() => normalizeGrowthPlanInput({ targetCareerId: '../admin', durationDays: 30, cadence: 'balanced', timezone: 'UTC' })).toThrow('INVALID_PLAN_INPUT');
    expect(() => normalizeGrowthPlanInput({ targetCareerId: 'designer', durationDays: 60, cadence: 'balanced', timezone: 'UTC' })).toThrow('INVALID_PLAN_INPUT');
    expect(() => normalizeGrowthPlanInput({ targetCareerId: 'designer', durationDays: 30, cadence: 'daily', timezone: 'UTC' })).toThrow('INVALID_PLAN_INPUT');
    expect(() => normalizeGrowthPlanInput({ targetCareerId: 'designer', durationDays: 30, cadence: 'balanced', timezone: 'Moon/Base' })).toThrow('INVALID_PLAN_INPUT');
  });

  it('creates the same deterministic task set for the same versioned input', () => {
    const input = normalizeGrowthPlanInput({ targetCareerId: 'data-analyst', durationDays: 90, cadence: 'balanced', timezone: 'Asia/Singapore' });
    const first = buildGrowthPlanTemplate(input);
    const second = buildGrowthPlanTemplate(input);
    expect(first).toEqual(second);
    expect(first).toHaveLength(12);
    expect(first[0]).toMatchObject({ sequence: 1, phase: 'orient', status: 'not_started', planVersion: 1 });
    expect(first.at(-1)?.dueDayOffset).toBeLessThanOrEqual(89);
  });

  it('uses the same career-specific advice for a Coach-created 30-day plan', () => {
    const input = normalizeGrowthPlanInput({ targetCareerId: 'data-analyst', durationDays: 30, cadence: 'balanced', timezone: 'UTC', source: 'coach', assessmentId: 'assessment-1' });
    const tasks = buildGrowthPlanTemplate(input);
    const coachTasks = buildCoachValuePlan('data-analyst').weeks.flatMap((week) => week.tasks);

    expect(tasks).toHaveLength(8);
    expect(tasks.map((item) => item.title)).toEqual(coachTasks.map((item) => item.title));
  });

  it('keeps the ordinary 30-day Growth template unchanged and isolates Coach advice by source', () => {
    const ordinary = normalizeGrowthPlanInput({ targetCareerId: 'data-analyst', durationDays: 30, cadence: 'balanced', timezone: 'UTC' });
    expect(buildGrowthPlanTemplate(ordinary)).toHaveLength(6);
    expect(buildGrowthPlanTemplate(ordinary)[0].rationaleCode).toBe('define_outcome');
    expect(() => normalizeGrowthPlanInput({ ...ordinary, source: 'coach' })).toThrow('INVALID_PLAN_INPUT');
  });

  it('uses only the frozen action statuses and keeps terminal states immutable', () => {
    expect(validateItemTransition('not_started', { status: 'in_progress' }, '2026-08-01')).toEqual({ status: 'in_progress' });
    expect(validateItemTransition('in_progress', { status: 'done' }, '2026-08-01')).toEqual({ status: 'done' });
    expect(() => validateItemTransition('done', { status: 'in_progress' }, '2026-08-01')).toThrow('INVALID_ITEM_TRANSITION');
    expect(() => validateItemTransition('not_started', { status: 'deferred' }, '2026-08-01')).toThrow('INVALID_ITEM_TRANSITION');
  });

  it('allows only approved plan state transitions', () => {
    expect(validatePlanTransition('draft', 'active')).toBe('active');
    expect(validatePlanTransition('active', 'paused')).toBe('paused');
    expect(validatePlanTransition('paused', 'active')).toBe('active');
    expect(() => validatePlanTransition('completed', 'active')).toThrow('PLAN_READONLY');
  });
});

describe('growth metrics and safe sharing', () => {
  it('calculates action progress without counting not-applicable work', () => {
    const metrics = calculateGrowthMetrics([
      { status: 'done', dueLocalDate: '2026-08-01' },
      { status: 'not_started', dueLocalDate: '2026-08-01' },
      { status: 'skipped', dueLocalDate: '2026-08-01' },
      { status: 'done', dueLocalDate: '2026-08-03' },
    ], '2026-08-01', 2, 3);
    expect(metrics).toEqual({ actionProgress: 33, eligibleItems: 3, completedItems: 1, momentum: 67, activeDays: 2, eligibleMomentumDays: 3 });
  });

  it('reopens only terminal actions without recording a daily check-in', () => {
    expect(validateReopenTransition('done')).toEqual({ status: 'in_progress' });
    expect(validateReopenTransition('skipped')).toEqual({ status: 'in_progress' });
    expect(() => validateReopenTransition('in_progress')).toThrow('ACTION_NOT_CLOSED');
  });

  it('keeps share snapshots to the frozen allow-list', () => {
    expect(safeShareSnapshot({ displayNameMode: 'anonymous', planDuration: 30, achievementCode: 'first_checkin' }))
      .toEqual({ displayNameMode: 'anonymous', planDuration: 30, achievementCode: 'first_checkin' });
    expect(safeShareSnapshot({ displayNameMode: 'anonymous', planDuration: 90, completionBand: 'building' }))
      .toEqual({ displayNameMode: 'anonymous', planDuration: 90, completionBand: 'building' });
    expect(() => safeShareSnapshot({ displayNameMode: 'anonymous', planDuration: 30, actionPhase: 'prepare', achievementCode: 'first_checkin' })).toThrow('UNSAFE_SHARE_FIELD');
    expect(() => safeShareSnapshot({ displayNameMode: 'anonymous', planDuration: 30, achievementCode: 'first_checkin', completionBand: 'building' })).toThrow('UNSAFE_SHARE_FIELD');
    expect(() => safeShareSnapshot({ displayNameMode: 'first_name', planDuration: 30, achievementCode: 'first_checkin' })).toThrow('UNSAFE_SHARE_FIELD');
    expect(() => safeShareSnapshot({ displayNameMode: 'anonymous', planDuration: 30, achievementCode: 'first_checkin', reflection: 'private' })).toThrow('UNSAFE_SHARE_FIELD');
  });

  it('reads legacy stored cards through the current public allow-list', () => {
    expect(storedSafeShareSnapshot({
      displayNameMode: 'anonymous', planDuration: 90, actionPhase: 'apply',
      achievementCode: 'first_week_review', completionBand: 'steady', reflection: 'private',
    })).toEqual({ displayNameMode: 'anonymous', planDuration: 90, achievementCode: 'first_week_review' });
    expect(storedSafeShareSnapshot({
      displayNameMode: 'anonymous', planDuration: 30, actionPhase: 'prepare', reflection: 'private',
    })).toEqual({ displayNameMode: 'anonymous', planDuration: 30, completionBand: 'started' });
  });
});
