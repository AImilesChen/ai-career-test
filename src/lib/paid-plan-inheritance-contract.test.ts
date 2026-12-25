import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');

describe('Resume Direction Pack inheritance contract', () => {
  it('generates a report for both direct paid products', () => {
    const stripe = source('src/lib/server/stripe.ts');
    expect(stripe).toContain("['report', 'resume'].includes(order.plan)");
  });

  it('allows direct pack owners to create, read, and download their inherited report', () => {
    const jobs = source('src/app/api/v1/assessments/[id]/report-jobs/route.ts');
    const report = source('src/app/api/v1/assessments/[id]/report/route.ts');
    const resend = source('src/app/api/v1/assessments/[id]/report/resend/route.ts');
    const policy = source('src/lib/server/assessments.ts');
    for (const endpoint of [jobs, report, resend]) {
      expect(endpoint).toContain('await ownedReportOrder(id, session)');
      expect(endpoint).toContain('getReportJobByOrderId(orderId)');
    }
    expect(policy).toContain("o.plan IN ('report','resume') AND o.status='fulfilled' AND o.entitlement='active'");
    expect(policy).toContain('a.user_id=o.user_id');
    expect(report).toContain("j.assessment_id=o.assessment_id AND o.plan IN ('report','resume')");
  });

  it('allows direct pack owners to use the same five-session coach allowance', () => {
    const coach = source('src/lib/server/coach.ts');
    const revocation = source('src/lib/server/coach-revocation.ts');
    expect(coach.match(/plan IN \('report','resume'\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(revocation.match(/plan IN \('report','resume'\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(coach).toContain('limit: 5');
  });

  it('migrates coach ledger reactivation to recognize both direct paid products', () => {
    const migration = source('migrations/0024_resume_pack_inherits_report.sql');
    expect(migration.match(/plan IN \('report','resume'\)/g)?.length).toBe(2);
  });
});