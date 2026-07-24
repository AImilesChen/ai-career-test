import { env } from './env';

export type Job = { id: string; title: string; company: string; location: string; description: string; url: string | null; createdAt: string | null };
function stripHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 2000);
}
function safeUrl(value: unknown): string | null { try { const url = new URL(String(value)); return url.protocol === 'https:' ? url.toString() : null; } catch { return null; } }
export function normalizeAdzunaJob(raw: unknown): Job | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const company = typeof r.company === 'object' && r.company ? r.company as Record<string, unknown> : {};
  const location = typeof r.location === 'object' && r.location ? r.location as Record<string, unknown> : {};
  const title = stripHtml(r.title); const id = String(r.id || '');
  if (!id || !title) return null;
  return { id: id.slice(0, 200), title, company: stripHtml(company.display_name) || 'Company not listed', location: stripHtml(location.display_name) || 'Location not listed', description: stripHtml(r.description), url: safeUrl(r.redirect_url), createdAt: typeof r.created === 'string' ? r.created : null };
}
export function isFreshJobCache(expiresAt: string, now = Date.now()) { const time = Date.parse(expiresAt); return Number.isFinite(time) && time >= now; }
export async function fetchAdzunaJobs(input: { appId?: string; appKey?: string; careers: string[]; country?: string; page?: number; fetcher?: typeof fetch; timeoutMs?: number }): Promise<{ status: 'available' | 'empty' | 'unavailable'; jobs: Job[]; attribution: { label: string; url: string } }> {
  const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };
  if (!input.appId || !input.appKey || !input.careers.length) return { status: 'unavailable', jobs: [], attribution };
  const country = /^[a-z]{2}$/.test(input.country || '') ? input.country! : 'us'; const page = Math.min(3, Math.max(1, input.page || 1));
  const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/${page}`);
  url.searchParams.set('app_id', input.appId); url.searchParams.set('app_key', input.appKey); url.searchParams.set('what', input.careers.slice(0, 3).join(' OR ')); url.searchParams.set('results_per_page', '10');
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), input.timeoutMs || 5000);
  try {
    const response = await (input.fetcher || fetch)(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return { status: 'unavailable', jobs: [], attribution };
    const data = await response.json() as { results?: unknown[] };
    if (!Array.isArray(data.results)) return { status: 'unavailable', jobs: [], attribution };
    const jobs = data.results.map(normalizeAdzunaJob).filter((v): v is Job => !!v);
    return { status: jobs.length ? 'available' : 'empty', jobs, attribution };
  } catch { return { status: 'unavailable', jobs: [], attribution }; } finally { clearTimeout(timeout); }
}

type Db = ReturnType<typeof env>['DB'];
function careerNames(matches: unknown): string[] {
  try {
    const parsed = typeof matches === 'string' ? JSON.parse(matches) : matches;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: unknown) => typeof item === 'string' ? item : (item as Record<string, unknown>)?.title || (item as Record<string, unknown>)?.name).filter((v): v is string => typeof v === 'string' && !!v.trim()).slice(0, 3);
  } catch { return []; }
}
export async function loadJobFeed(userId: string, assessmentId: string, page = 1, db: Db = env().DB) {
  const access = await db.prepare(`SELECT 1 ok FROM orders WHERE user_id = ? AND assessment_id = ? AND status = 'fulfilled' AND entitlement = 'active' AND plan IN ('report','resume','report_to_resume_addon') LIMIT 1`).bind(userId, assessmentId).first();
  const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };
  if (!access) return { access: 'locked' as const, status: 'unavailable' as const, jobs: [], attribution };
  const assessment = await db.prepare('SELECT matches FROM assessments WHERE id = ? AND user_id = ?').bind(assessmentId, userId).first();
  const careers = careerNames(assessment?.matches);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(careers.join('|').toLowerCase()));
  const keywordHash = Array.from(new Uint8Array(digest)).slice(0, 12).map(v => v.toString(16).padStart(2, '0')).join('');
  const cacheKey = `job_feed:us:${keywordHash}:${Math.min(3, Math.max(1, page))}`;
  const cached = await db.prepare('SELECT payload, expires_at FROM job_feed_cache WHERE cache_key = ?').bind(cacheKey).first();
  if (cached && isFreshJobCache(String(cached.expires_at))) {
    try { const value = JSON.parse(String(cached.payload)); return { access: 'active' as const, ...value, cached: true }; } catch { /* refresh invalid cache */ }
  }
  const result = await fetchAdzunaJobs({ appId: env().ADZUNA_APP_ID, appKey: env().ADZUNA_APP_KEY, careers, page });
  if (result.status !== 'unavailable') {
    const now = new Date();
    await db.prepare(`INSERT INTO job_feed_cache (cache_key,provider,payload,fetched_at,expires_at) VALUES (?,'adzuna',?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at,expires_at=excluded.expires_at`).bind(cacheKey, JSON.stringify(result), now.toISOString(), new Date(now.getTime() + 864e5).toISOString()).run();
  }
  return { access: 'active' as const, ...result, cached: false };
}
