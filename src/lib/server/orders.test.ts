import { describe, expect, it } from 'vitest';
import { PLAN_AMOUNTS } from './orders';

describe('PLAN_AMOUNTS', () => {
  it('matches the frozen one-time USD prices in cents', () => {
    expect(PLAN_AMOUNTS).toEqual({ report: 999, resume: 1999, report_to_resume_addon: 1000 });
  });
});
