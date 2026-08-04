import { beforeEach, describe, expect, it, vi } from 'vitest';

let stored: Record<string, unknown> | null = null;
class Statement {
  args: unknown[] = [];
  constructor(public sql: string) {}
  bind(...args: unknown[]) { this.args = args; return this; }
  async first() {
    if (this.sql.includes('SELECT id,target_id')) return stored ? { id: stored.id, target_id: stored.target_id } : null;
    if (this.sql.includes('SELECT * FROM job_feed_workspace_items')) return stored;
    return null;
  }
  async all() { return { results: stored ? [stored] : [] }; }
  async run() { return { meta: { changes: stored ? 1 : 0 } }; }
}
const db = {
  prepare(sql: string) { return new Statement(sql); },
  async batch(statements: Statement[]) {
    const write = statements.find((item) => item.sql.includes('INSERT INTO job_feed_workspace_items'))!;
    const a = write.args;
    stored = { id: a[0], user_id: a[1], assessment_id: a[2], provider_job_id: a[3], target_id: a[4], title: a[5], company_name: a[6], location: a[7], description: a[8], provider_url: a[9], posted_at: a[10], preference: a[11], application_status: a[12], created_at: a[13], updated_at: a[14] };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ id: 'session-1', userId: 'user-1', csrfToken: '' }) }));
vi.mock('@/lib/server/ratelimit', () => ({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock('@/lib/server/job-feed', () => ({
  normalizeJobFeedPage: (value: unknown) => Math.max(1, Math.min(3, Number(value) || 1)),
  loadJobFeed: async () => ({ access: 'active', jobs: [{ id: 'provider-1', title: 'Product Analyst', company: 'Beta', location: 'Remote', description: 'Build product insights.', url: 'https://www.adzuna.com/details/1', createdAt: '2026-08-03T00:00:00Z' }] }),
}));
import { listSavedJobs, saveJobFeedAction, updateSavedJobStatus } from '@/lib/server/job-feed-workspace';

const request = (body: unknown) => new Request('https://aicareertest.work/v1/job-feed/actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const job = { id: 'provider-1', title: 'Product Analyst', company: 'Beta', location: 'Remote', description: 'Build product insights.', url: 'https://www.adzuna.com/details/1', createdAt: '2026-08-03T00:00:00Z' };

describe('job feed private workspace server contract', () => {
  beforeEach(() => { stored = null; });
  it('saves a private provider snapshot and creates a reusable job target reference', async () => {
    const result = await saveJobFeedAction(request({ action: 'save', assessmentId: 'assessment-1', job: { ...job, description: 'Client-forged description.' } }));
    expect(result.item).toMatchObject({ providerJobId: 'provider-1', preference: 'saved', applicationStatus: 'saved', description: 'Build product insights.' });
    expect(result.item.targetId).toMatch(/^job_target_/);
    expect(await listSavedJobs(new Request('https://aicareertest.work/v1/job-feed/saved'))).toMatchObject({ items: [{ title: 'Product Analyst' }] });
  });
  it('rejects unsafe provider URLs before any record is written', async () => {
    await expect(saveJobFeedAction(request({ action: 'save', assessmentId: 'assessment-1', job: { ...job, url: 'javascript:alert(1)' } }))).rejects.toMatchObject({ code: 'invalid_job_url', status: 400 });
    expect(stored).toBeNull();
  });
  it('fails closed when an application status update does not belong to the current user', async () => {
    const update = new Request('https://aicareertest.work/v1/job-feed/saved/missing', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applicationStatus: 'offer' }) });
    await expect(updateSavedJobStatus(update, 'missing')).rejects.toMatchObject({ code: 'saved_job_not_found', status: 404 });
  });
});
