import { env } from './env';
import { requireSession, type Session } from './session';
import { loadJobFeed, normalizeJobFeedPage } from './job-feed';
import { checkRateLimit } from './ratelimit';

const STATUSES = new Set(['saved', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn']);
type Row = Record<string, unknown>;
export type JobSnapshot = { id: string; title: string; company: string; location: string; description: string; url: string | null; createdAt: string | null };

function fail(message: string, status: number, code: string): never {
  throw Object.assign(new Error(message), { status, code });
}
function text(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(`${label} is invalid.`, 400, 'invalid_job');
  return value.trim();
}
function optionalUrl(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const raw = text(value, 2048, 'Job URL');
  try { const parsed = new URL(raw); if (parsed.protocol !== 'https:') throw new Error(); return parsed.toString(); } catch { fail('Job URL is invalid.', 400, 'invalid_job_url'); }
}
async function owner(request: Request): Promise<Session & { userId: string }> {
  const session = await requireSession(request);
  if (!session?.userId) fail('Authentication required.', 401, 'authentication_required');
  if (!['GET', 'HEAD'].includes(request.method.toUpperCase()) && session.csrfToken) {
    const token = request.headers.get('x-csrf-token') || '';
    if (!token || token !== session.csrfToken) fail('Request verification failed.', 403, 'csrf_rejected');
  }
  return session as Session & { userId: string };
}
function dto(row: Row) {
  return {
    id: row.id, targetId: row.target_id || null, assessmentId: row.assessment_id,
    providerJobId: row.provider_job_id, title: row.title, company: row.company_name,
    location: row.location, description: row.description, providerUrl: row.provider_url || null,
    postedAt: row.posted_at || null, preference: row.preference,
    applicationStatus: row.application_status || null, updatedAt: row.updated_at,
  };
}
function validateJob(value: unknown): JobSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Job snapshot is required.', 400, 'invalid_job');
  const item = value as Record<string, unknown>;
  return { id: text(item.id, 200, 'Job ID'), title: text(item.title, 160, 'Title'), company: text(item.company, 160, 'Company'), location: text(item.location, 240, 'Location'), description: text(item.description, 6000, 'Description'), url: optionalUrl(item.url), createdAt: typeof item.createdAt === 'string' ? item.createdAt : null };
}

export async function saveJobFeedAction(request: Request) {
  const session = await owner(request);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action;
  if (action !== 'save' && action !== 'dismiss') fail('Action must be save or dismiss.', 400, 'invalid_action');
  const assessmentId = text(body?.assessmentId, 160, 'Assessment ID');
  const submittedJob = validateJob(body?.job);
  const page = normalizeJobFeedPage(Number(body?.page || 1));
  const db = env().DB;
  const rate = await checkRateLimit(`job-feed-workspace:${session.userId}`, 30);
  if (!rate.allowed) fail('Too many job actions. Try again shortly.', 429, 'job_feed_rate_limited');
  const source = await loadJobFeed(session.userId, assessmentId, page, db);
  if (source.access !== 'active') fail('This Job Feed is not available.', 403, 'job_feed_access_required');
  const providerJob = source.jobs.find((candidate) => candidate.id === submittedJob.id);
  if (!providerJob || providerJob.title !== submittedJob.title || providerJob.company !== submittedJob.company || providerJob.url !== submittedJob.url) {
    fail('This job is not part of the current Job Feed page.', 400, 'job_source_mismatch');
  }
  const job = providerJob;
  const current = await db.prepare('SELECT id,target_id FROM job_feed_workspace_items WHERE user_id=? AND provider_job_id=? LIMIT 1').bind(session.userId, job.id).first() as Row | null;
  const id = String(current?.id || `saved_job_${crypto.randomUUID().replaceAll('-', '')}`);
  const targetId = action === 'save' ? String(current?.target_id || `job_target_${crypto.randomUUID().replaceAll('-', '')}`) : (current?.target_id ? String(current.target_id) : null);
  const at = new Date().toISOString();
  const statements = [];
  if (action === 'save') statements.push(db.prepare(`INSERT INTO journey_targets (target_id,user_id,target_type,career_entry_id,role_title,company_name,jd_text,version,created_at,updated_at,delete_at)
    VALUES (?,?,'job',NULL,?,?,?,1,?,?,?) ON CONFLICT(target_id) DO UPDATE SET role_title=excluded.role_title,company_name=excluded.company_name,jd_text=excluded.jd_text,version=journey_targets.version+1,updated_at=excluded.updated_at,delete_at=excluded.delete_at`).bind(targetId, session.userId, job.title, job.company, job.description, at, at, '9999-12-31T23:59:59.999Z'));
  statements.push(db.prepare(`INSERT INTO job_feed_workspace_items (id,user_id,assessment_id,provider_job_id,target_id,title,company_name,location,description,provider_url,posted_at,preference,application_status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider_job_id) DO UPDATE SET assessment_id=excluded.assessment_id,target_id=excluded.target_id,title=excluded.title,company_name=excluded.company_name,location=excluded.location,description=excluded.description,provider_url=excluded.provider_url,posted_at=excluded.posted_at,preference=excluded.preference,application_status=CASE WHEN excluded.preference='saved' THEN COALESCE(job_feed_workspace_items.application_status,'saved') ELSE NULL END,updated_at=excluded.updated_at`).bind(id, session.userId, assessmentId, job.id, targetId, job.title, job.company, job.location, job.description, job.url, job.createdAt, action === 'save' ? 'saved' : 'dismissed', action === 'save' ? 'saved' : null, at, at));

  await db.batch(statements);
  const row = await db.prepare('SELECT * FROM job_feed_workspace_items WHERE id=? AND user_id=?').bind(id, session.userId).first() as Row | null;
  if (!row) fail('Saved job could not be read.', 500, 'saved_job_write_failed');
  return { item: dto(row) };
}

export async function listSavedJobs(request: Request) {
  const session = await owner(request);
  const rows = await env().DB.prepare(`SELECT j.* FROM job_feed_workspace_items j WHERE j.user_id=? AND j.preference='saved'
    AND EXISTS (SELECT 1 FROM orders o WHERE o.user_id=j.user_id AND o.assessment_id=j.assessment_id AND o.status='fulfilled' AND o.entitlement='active' AND o.plan IN ('report','resume') AND EXISTS (SELECT 1 FROM assessments a WHERE a.id=o.assessment_id AND a.user_id=o.user_id)) ORDER BY j.updated_at DESC`).bind(session.userId).all() as { results: Row[] };
  return { items: rows.results.map(dto) };
}

export async function updateSavedJobStatus(request: Request, id: string) {
  const session = await owner(request);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const status = body?.applicationStatus;
  if (typeof status !== 'string' || !STATUSES.has(status)) fail('Application status is invalid.', 400, 'invalid_application_status');
  const result = await env().DB.prepare(`UPDATE job_feed_workspace_items SET application_status=?,updated_at=? WHERE id=? AND user_id=? AND preference='saved'
    AND EXISTS (SELECT 1 FROM orders o WHERE o.user_id=job_feed_workspace_items.user_id AND o.assessment_id=job_feed_workspace_items.assessment_id AND o.status='fulfilled' AND o.entitlement='active' AND o.plan IN ('report','resume') AND EXISTS (SELECT 1 FROM assessments a WHERE a.id=o.assessment_id AND a.user_id=o.user_id))`).bind(status, new Date().toISOString(), id, session.userId).run();
  if (!result.meta?.changes) fail('Saved job was not found.', 404, 'saved_job_not_found');
  const row = await env().DB.prepare('SELECT * FROM job_feed_workspace_items WHERE id=? AND user_id=?').bind(id, session.userId).first() as Row | null;
  if (!row) fail('Saved job could not be read.', 500, 'saved_job_read_failed');
  return { item: dto(row) };
}

export async function getJobFeedPreferences(userId: string, providerIds: string[]) {
  if (!providerIds.length) return new Map<string, { preference: string; targetId: string | null }>();
  const placeholders = providerIds.map(() => '?').join(',');
  const rows = await env().DB.prepare(`SELECT provider_job_id,preference,target_id FROM job_feed_workspace_items WHERE user_id=? AND provider_job_id IN (${placeholders})`).bind(userId, ...providerIds).all() as { results: Row[] };
  const preferences = new Map<string, { preference: string; targetId: string | null }>();
  for (const row of rows.results) preferences.set(String(row.provider_job_id), { preference: String(row.preference), targetId: row.target_id ? String(row.target_id) : null });
  return preferences;
}
