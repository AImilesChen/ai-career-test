import { env } from './env';

const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };
type Db = ReturnType<typeof env>['DB'];
const STALE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type JobFeedUnavailableReason =
  | 'configuration_missing'
  | 'provider_auth_failed'
  | 'provider_rate_limited'
  | 'provider_timeout'
  | 'provider_network_error'
  | 'provider_unavailable'
  | 'provider_invalid_response'
  | 'no_career_matches';

type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string | null;
  createdAt: string | null;
};

type AvailableResult = { status: 'available'; jobs: Job[]; attribution: typeof attribution; stale?: boolean };
type EmptyResult = { status: 'empty'; jobs: []; attribution: typeof attribution };
type UnavailableResult = { status: 'unavailable'; reason: JobFeedUnavailableReason; jobs: []; attribution: typeof attribution };
export type AdzunaResult = AvailableResult | EmptyResult | UnavailableResult;

type Diagnostic = {
  event: 'job_feed_provider_unavailable';
  reason: JobFeedUnavailableReason;
  providerStatus: number | null;
  elapsedMs: number;
  keywordCount: number;
};

type Logger = (diagnostic: Diagnostic) => void;

function text(value: unknown, fallback = '') {
  return String(value ?? fallback).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

function safeUrl(value: unknown) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeAdzunaJob(raw: Record<string, unknown>) {
  const company = raw.company && typeof raw.company === 'object' ? raw.company as Record<string, unknown> : {};
  const location = raw.location && typeof raw.location === 'object' ? raw.location as Record<string, unknown> : {};
  const title = text(raw.title).slice(0, 180);
  const id = text(raw.id).slice(0, 120);
  if (!id || !title) return null;
  return {
    id,
    title,
    company: text(company.display_name, 'Company not listed').slice(0, 160),
    location: text(location.display_name, 'United States').slice(0, 160),
    description: text(raw.description).slice(0, 480),
    url: safeUrl(raw.redirect_url),
    createdAt: raw.created ? text(raw.created).slice(0, 40) : null,
  };
}

export function isFreshJobCache(expiresAt: string, now = Date.now()) {
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

export async function buildJobFeedCacheKey(careers: string[], page: number) {
  const primaryCareer = careers[0]?.trim().toLowerCase() || '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(primaryCareer));
  const keywordHash = Array.from(new Uint8Array(digest)).slice(0, 12).map((value) => value.toString(16).padStart(2, '0')).join('');
  return `job_feed:v2:us:${keywordHash}:${normalizeJobFeedPage(page)}`;
}

export function normalizeJobFeedPage(page: number) {
  if (!Number.isFinite(page)) return 1;
  return Math.min(3, Math.max(1, Math.floor(page)));
}

function normalizeCachedJob(raw: unknown): Job | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = text(item.id).slice(0, 120);
  const title = text(item.title).slice(0, 180);
  const company = text(item.company).slice(0, 160);
  const location = text(item.location).slice(0, 160);
  if (!id || !title || !company || !location || typeof item.description !== 'string') return null;
  return {
    id,
    title,
    company,
    location,
    description: text(item.description).slice(0, 480),
    url: item.url == null ? null : safeUrl(item.url),
    createdAt: typeof item.createdAt === 'string' ? text(item.createdAt).slice(0, 40) : null,
  };
}

function parseJobCachePayload(payload: unknown): AvailableResult | EmptyResult | null {
  try {
    const value = JSON.parse(String(payload || '')) as Record<string, unknown>;
    if (value.status === 'empty' && Array.isArray(value.jobs) && value.jobs.length === 0) return { status: 'empty', jobs: [], attribution };
    if (value.status !== 'available' || !Array.isArray(value.jobs) || value.jobs.length === 0) return null;
    const jobs = value.jobs.map(normalizeCachedJob).filter((job): job is Job => Boolean(job)).slice(0, 10);
    return jobs.length ? { status: 'available', jobs, attribution } : null;
  } catch {
    return null;
  }
}

export function parseStaleJobCache(
  cached: { payload?: unknown; fetched_at?: unknown } | null | undefined,
  now = Date.now(),
): AvailableResult | null {
  if (!cached) return null;
  const fetchedAt = Date.parse(String(cached.fetched_at || ''));
  if (!Number.isFinite(fetchedAt) || fetchedAt > now || now - fetchedAt > STALE_CACHE_MAX_AGE_MS) return null;
  const value = parseJobCachePayload(cached.payload);
  return value?.status === 'available' ? { ...value, stale: true } : null;
}

function unavailable(reason: JobFeedUnavailableReason): UnavailableResult {
  return { status: 'unavailable', reason, jobs: [], attribution };
}

function diagnose(logger: Logger, reason: JobFeedUnavailableReason, providerStatus: number | null, startedAt: number, keywordCount: number) {
  logger({ event: 'job_feed_provider_unavailable', reason, providerStatus, elapsedMs: Date.now() - startedAt, keywordCount });
}

export async function fetchAdzunaJobs({
  appId,
  appKey,
  careers,
  page = 1,
  fetcher = fetch,
  logger = (diagnostic) => console.warn(JSON.stringify(diagnostic)),
}: {
  appId?: string;
  appKey?: string;
  careers: string[];
  page?: number;
  fetcher?: typeof fetch;
  logger?: Logger;
}): Promise<AdzunaResult> {
  const startedAt = Date.now();
  const trimmedAppId = String(appId || '').trim();
  const trimmedAppKey = String(appKey || '').trim();
  const keywords = careers.map((career) => career.trim()).filter(Boolean).slice(0, 3);
  if (!trimmedAppId || !trimmedAppKey) {
    diagnose(logger, 'configuration_missing', null, startedAt, keywords.length);
    return unavailable('configuration_missing');
  }
  if (!keywords.length) {
    diagnose(logger, 'no_career_matches', null, startedAt, 0);
    return unavailable('no_career_matches');
  }

  const normalizedPage = normalizeJobFeedPage(page);
  const url = new URL(`https://api.adzuna.com/v1/api/jobs/us/search/${normalizedPage}`);
  url.searchParams.set('app_id', trimmedAppId);
  url.searchParams.set('app_key', trimmedAppKey);
  url.searchParams.set('what', keywords[0]);
  url.searchParams.set('results_per_page', '10');
  url.searchParams.set('content-type', 'application/json');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetcher(url.toString(), { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) {
      const reason: JobFeedUnavailableReason = response.status === 401 || response.status === 403
        ? 'provider_auth_failed'
        : response.status === 429
          ? 'provider_rate_limited'
          : 'provider_unavailable';
      diagnose(logger, reason, response.status, startedAt, keywords.length);
      return unavailable(reason);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      diagnose(logger, 'provider_invalid_response', response.status, startedAt, keywords.length);
      return unavailable('provider_invalid_response');
    }
    const rawJobs = data && typeof data === 'object' ? (data as Record<string, unknown>).results : null;
    if (!Array.isArray(rawJobs)) {
      diagnose(logger, 'provider_invalid_response', response.status, startedAt, keywords.length);
      return unavailable('provider_invalid_response');
    }
    const jobs = rawJobs.map((item) => item && typeof item === 'object' ? normalizeAdzunaJob(item as Record<string, unknown>) : null).filter((item): item is Job => Boolean(item)).slice(0, 10);
    return jobs.length ? { status: 'available', jobs, attribution } : { status: 'empty', jobs: [], attribution };
  } catch (error) {
    const reason: JobFeedUnavailableReason = error instanceof DOMException && error.name === 'AbortError' ? 'provider_timeout' : 'provider_network_error';
    diagnose(logger, reason, null, startedAt, keywords.length);
    return unavailable(reason);
  } finally {
    clearTimeout(timeout);
  }
}

function parseCareers(matches: unknown) {
  try {
    const parsed = typeof matches === 'string' ? JSON.parse(matches) : matches;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: unknown) => typeof item === 'string' ? item : (item as Record<string, unknown>)?.title || (item as Record<string, unknown>)?.name).filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).slice(0, 3);
  } catch {
    return [];
  }
}

export async function loadJobFeed(userId: string, assessmentId: string, page = 1, db: Db = env().DB) {
  const access = await db.prepare(`SELECT 1 ok FROM orders WHERE user_id = ? AND assessment_id = ? AND status = 'fulfilled' AND entitlement = 'active' AND plan IN ('report','resume','report_to_resume_addon') LIMIT 1`).bind(userId, assessmentId).first();
  if (!access) return { access: 'locked' as const, status: 'unavailable' as const, reason: 'configuration_missing' as const, jobs: [], attribution };
  const assessment = await db.prepare('SELECT matches FROM assessments WHERE id = ? AND user_id = ?').bind(assessmentId, userId).first();
  const careers = parseCareers(assessment?.matches);
  const normalizedPage = normalizeJobFeedPage(page);
  const cacheKey = await buildJobFeedCacheKey(careers, normalizedPage);
  const cached = await db.prepare('SELECT payload, fetched_at, expires_at FROM job_feed_cache WHERE cache_key = ?').bind(cacheKey).first();
  if (cached && isFreshJobCache(String(cached.expires_at))) {
    const value = parseJobCachePayload(cached.payload);
    if (value) return { access: 'active' as const, ...value, cached: true, stale: false };
  }
  const result = await fetchAdzunaJobs({ appId: env().ADZUNA_APP_ID, appKey: env().ADZUNA_APP_KEY, careers, page: normalizedPage });
  if (result.status === 'unavailable') {
    const fallback = parseStaleJobCache(cached as { payload?: unknown; fetched_at?: unknown });
    if (fallback) return { access: 'active' as const, ...fallback, cached: true };
  } else {
    const now = new Date();
    await db.prepare(`INSERT INTO job_feed_cache (cache_key,provider,payload,fetched_at,expires_at) VALUES (?,'adzuna',?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at,expires_at=excluded.expires_at`).bind(cacheKey, JSON.stringify(result), now.toISOString(), new Date(now.getTime() + 86_400_000).toISOString()).run();
  }
  return { access: 'active' as const, ...result, cached: false, stale: false };
}
