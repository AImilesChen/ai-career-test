import { describe, expect, it } from 'vitest';
import { buildCoachValuePlan, storedCoachValuePlan } from './coach-value-plan';

describe('Career Coach P1 value plan', () => {
  it('builds a career-specific skill route and reviewed resource mix', () => {
    const plan = buildCoachValuePlan('Data Analyst');

    expect(plan.targetCareerId).toBe('data-analyst');
    expect(plan.skills.map((item) => item.name).join(' ')).toMatch(/SQL/i);
    expect(plan.skills.map((item) => item.name).join(' ')).toMatch(/visual/i);
    expect(plan.resources.map((item) => item.kind)).toEqual(['Book', 'Course', 'On-site', 'Project']);
    expect(plan.resources.find((item) => item.kind === 'On-site')?.href).toBe('/growth/library');
  });

  it('turns the route into four explicit weeks with daily work, done criteria, and fallback actions', () => {
    const plan = buildCoachValuePlan('Product Manager');

    expect(plan.weeks).toHaveLength(4);
    expect(plan.weeks.map((week) => week.week)).toEqual([1, 2, 3, 4]);
    expect(plan.weeks.every((week) => week.outcome.length > 10 && week.tasks.length === 2)).toBe(true);
    expect(plan.weeks.flatMap((week) => week.tasks).every((task) => /^Day \d+/.test(task.day))).toBe(true);
    expect(plan.weeks.flatMap((week) => week.tasks).every((task) => task.doneWhen.length > 10)).toBe(true);
    expect(plan.weeks.flatMap((week) => week.tasks).every((task) => task.alternative.length > 10)).toBe(true);
  });

  it('fails safely to a useful general route for an unfamiliar career title', () => {
    const plan = buildCoachValuePlan('Museum Collections Coordinator');
    expect(plan.skills).toHaveLength(3);
    expect(plan.weeks.flatMap((week) => week.tasks)).toHaveLength(8);
    expect(JSON.stringify(plan)).not.toMatch(/undefined|null/);
  });

  it('prioritizes UX and design signals over broad research or product matches', () => {
    expect(buildCoachValuePlan('UX Researcher').skills[0].name).toBe('User research and problem framing');
    expect(buildCoachValuePlan('Product Designer').skills[0].name).toBe('User research and problem framing');
  });

  it('accepts only complete bounded server snapshots', () => {
    const plan = buildCoachValuePlan('Data Analyst');
    expect(storedCoachValuePlan(plan)).toEqual(plan);
    expect(storedCoachValuePlan({ ...plan, resources: [] })).toBeNull();
    expect(storedCoachValuePlan({ ...plan, weeks: [{ week: 1, outcome: 'short', tasks: [] }] })).toBeNull();
    expect(storedCoachValuePlan({ ...plan, resources: plan.resources.map((item, index) => index === 2 ? { ...item, href: 'https://evil.example' } : item) })).toBeNull();
  });
});
