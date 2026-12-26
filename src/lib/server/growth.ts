import { membership } from './career-access';
import { env } from '@/lib/server/env';
import { requireSession } from '@/lib/server/session';
import {
  buildGrowthPlanTemplate,
  calculateGrowthMetrics,
  normalizeGrowthPlanInput,
  safeShareSnapshot,
  storedSafeShareSnapshot,
  validateItemTransition,
  validatePlanTransition,
  validateReopenTransition,
  type GrowthItemStatus,
  type GrowthPlanStatus,
  type SafeShareSnapshot,
} from '@/lib/growth-contract';
import { buildCoachValuePlan, storedCoachValuePlan } from '@/lib/coach-value-plan';
import { getEligibleInterviewCatalogItem, listEligibleInterviewCatalogItems } from '@/lib/server/journey-catalog';
import { buildInterviewRecommendations } from '@/lib/growth-library-personalization';

type Row = Record<string, unknown>;
interface GrowthStatement {
  bind(...values: unknown[]): GrowthStatement;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}
interface GrowthDb {
  prepare(sql: string): GrowthStatement;
  batch(statements: GrowthStatement[]): Promise<Array<{ results?: Row[]; meta?: { changes?: number } }>>;
}
type Db = GrowthDb;

export class GrowthError extends Error {
  constructor(public code: string, public status: number, message = code) { super(message); }
}

export function growthError(message: string, status: number, code: string): GrowthError {
  return new GrowthError(code, status, message);
}

const MUTABLE_ORIGINS = ['https://aicareertest.work', 'https://www.aicareertest.work'];
const OBSTACLES = ['time', 'clarity', 'materials', 'confidence', 'other'] as const;
const REVIEW_OBSTACLES = ['time', 'clarity', 'materials', 'confidence', 'other'] as const;

function database(): Db { return env().DB as GrowthDb; }
function nowIso(): string { return new Date().toISOString(); }
function id(prefix: string): string { return `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`; }
function error(code: string, status: number): never { throw new GrowthError(code, status); }

async function growthJson(request: Request, maxBytes = 16_384): Promise<Row> {
  const lengthHeader = request.headers.get('content-length');
  if (lengthHeader !== null) {
    if (!/^\d+$/.test(lengthHeader)) error('INVALID_CONTENT_LENGTH', 400);
    if (Number(lengthHeader) > maxBytes) error('REQUEST_TOO_LARGE', 413);
  }
  if (!request.body) error('INVALID_REQUEST_BODY', 422);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      error('REQUEST_TOO_LARGE', 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { error('INVALID_REQUEST_BODY', 422); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) error('INVALID_REQUEST_BODY', 422);
  return value as Row;
}

function canonicalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function safeExternalUrl(value: unknown): string | null {
  if (!value) return null;
  try { const url = new URL(String(value)); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export function growthEnabled(value = env().GROWTH_ENABLED): boolean {
  return value === '1' || value === 'true';
}

function requireGrowthEnabled(): void {
  if (!growthEnabled()) error('GROWTH_NOT_AVAILABLE', 503);
}

export function resolveGrowthAllowance(rows: Array<{ plan?: string; status?: string; entitlement?: string }>): 0 | 30 | 90 {
  return rows.reduce<0 | 30 | 90>((best, row) => {
    if (row.status !== 'fulfilled' || row.entitlement !== 'active') return best;
    const days = row.plan === 'resume' || row.plan === 'report_to_resume_addon' ? 90 : row.plan === 'report' ? 30 : 0;
    return Math.max(best, days) as 0 | 30 | 90;
  }, 0);
}

export function assertMutableGrowthRequest(request: Request, allowedOrigins = MUTABLE_ORIGINS): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return;
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const ownOrigin = new URL(request.url).origin;
  if (fetchSite === 'cross-site' || !origin || (origin !== ownOrigin && !allowedOrigins.includes(origin))) error('CSRF_REJECTED', 403);
}

export function currentLocalDate(timezone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function dueLocalDate(start: string, offset: number): string {
  const [year, month, day] = start.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return date.toISOString().slice(0, 10);
}

export function zonedLocalMidnightUtc(localDate: string, timezone: string): string {
  const [year, month, day] = localDate.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);
  let candidate = target;
  for (let pass = 0; pass < 3; pass += 1) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(candidate));
    const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    candidate += target - represented;
  }
  return new Date(candidate).toISOString();
}

export async function sha256Text(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseJson<T>(value: unknown, fallback: T): T {
  try { return typeof value === 'string' ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}

function slugifyCareer(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

function careerChoices(matches: unknown): Array<{ id: string; label: string }> {
  const parsed = parseJson<unknown[]>(matches, []);
  const seen = new Set<string>();
  return parsed.flatMap((entry) => {
    const label = typeof entry === 'string' ? entry.trim() : typeof entry === 'object' && entry ? String((entry as Row).title || (entry as Row).name || '').trim() : '';
    const careerId = slugifyCareer(label);
    if (!label || !careerId || seen.has(careerId)) return [];
    seen.add(careerId);
    return [{ id: careerId, label }];
  }).slice(0, 10);
}

interface EligibleOrder extends Row {
  id: string; plan: string; original_order_id?: string | null; assessment_id: string; matches: string; strongest: string;
}

async function eligibleOrders(userId: string): Promise<EligibleOrder[]> {
  const result = await database().prepare(`SELECT o.id,o.plan,o.original_order_id,o.assessment_id,o.fulfilled_at,o.created_at,a.matches,a.strongest,a.algorithm_version,a.data_version,a.result_json
    FROM orders o JOIN assessments a ON a.id=o.assessment_id
    WHERE o.user_id=? AND a.user_id=? AND o.status='fulfilled' AND o.entitlement='active'
      AND o.plan IN ('report','resume','report_to_resume_addon')
      AND NOT EXISTS (SELECT 1 FROM growth_entitlement_consumptions gc WHERE gc.user_id=o.user_id AND gc.source_order_id=o.id)
    ORDER BY CASE WHEN o.plan IN ('resume','report_to_resume_addon') THEN 90 ELSE 30 END DESC, COALESCE(o.fulfilled_at,o.created_at) DESC`)
    .bind(userId, userId).all<EligibleOrder>();
  return result.results;
}

function orderDays(order: EligibleOrder): 30 | 90 { return order.plan === 'report' && !order.id.startsWith('included_') ? 30 : 90; }

export function growthPlanSourceOrder(order: Pick<EligibleOrder, 'id' | 'plan' | 'original_order_id'>): string {
  if (order.plan !== 'report_to_resume_addon') return order.id;
  if (!order.original_order_id) error('GROWTH_ENTITLEMENT_INCONSISTENT', 409);
  return order.original_order_id;
}

export function fallbackReportActivation(order: Pick<EligibleOrder, 'id' | 'plan' | 'original_order_id'>, activation: Activation): Activation | null {
  if (order.plan !== 'report_to_resume_addon') return null;
  const sourceOrderId = growthPlanSourceOrder(order);
  const expiresLocalDate = dueLocalDate(activation.start_local_date, 30);
  return {
    ...activation,
    source_order_id: sourceOrderId,
    original_order_id: null,
    duration_days: 30,
    expires_local_date: expiresLocalDate,
    expiry_at: zonedLocalMidnightUtc(expiresLocalDate, activation.timezone),
    delete_at: zonedLocalMidnightUtc(dueLocalDate(expiresLocalDate, 14), activation.timezone),
    plan: 'report',
  };
}

interface Activation {
  user_id: string; source_order_id: string; source_assessment_id: string | null; source_snapshot_json: string; duration_days: number; timezone: string;
  original_order_id?: string | null;
  start_local_date: string; expires_local_date: string; expiry_at: string; delete_at: string; activated_at: string; plan?: string;
}

function orderFromActivation(activation: Activation): EligibleOrder {
  const snapshot = parseJson<Row>(activation.source_snapshot_json, {});
  return {
    id: activation.source_order_id,
    plan: String(activation.plan || (activation.duration_days === 90 ? 'resume' : 'report')),
    original_order_id: activation.original_order_id ? String(activation.original_order_id) : null,
    assessment_id: String(snapshot.assessmentId || activation.source_assessment_id || ''),
    matches: JSON.stringify(snapshot.matches ?? []),
    strongest: String(snapshot.strongest || 'balanced'),
    algorithm_version: snapshot.algorithmVersion || 'legacy-v0',
    data_version: snapshot.dataVersion || 'legacy-v0',
    result_json: JSON.stringify(snapshot.result ?? null),
  };
}

async function pickGrowthContext(userId: string, timezone?: string, activate = false, assessmentId?: string): Promise<{ order: EligibleOrder; activation: Activation | null; careers: Array<{ id: string; label: string }>; allowance: 30 | 90; newActivation: boolean }> {
  const now = nowIso();
  const active = await database().prepare(`SELECT ga.*,o.plan,o.original_order_id FROM growth_entitlement_activations ga
    JOIN orders o ON o.id=ga.source_order_id AND o.user_id=ga.user_id
    WHERE ga.user_id=? AND ga.expiry_at>? AND o.status='fulfilled' AND o.entitlement='active'
    ORDER BY ga.duration_days DESC,ga.activated_at DESC LIMIT 1`).bind(userId, now).first<Activation>();
  if (active && (!active.source_order_id.startsWith('included_') || await membership(userId))) {
    if (assessmentId && String(active.source_assessment_id) !== assessmentId) error('GROWTH_ASSESSMENT_MISMATCH', 409);
    const order = orderFromActivation(active);
    return { order, activation: active, careers: careerChoices(order.matches), allowance: active.duration_days as 30 | 90, newActivation: false };
  }

  const eligible = await eligibleOrders(userId);
  const orders = eligible.some(o => o.id.startsWith('included_')) && !await membership(userId)
    ? eligible.filter(o => !o.id.startsWith('included_')) : eligible;
  if (!orders.length) error('GROWTH_ENTITLEMENT_INACTIVE', 403);
  const firstUnactivated = assessmentId ? orders.find((order) => String(order.assessment_id) === assessmentId) : orders[0];
  if (!firstUnactivated) error('GROWTH_ASSESSMENT_MISMATCH', 409);
  if (!activate) return { order: firstUnactivated, activation: null, careers: careerChoices(firstUnactivated.matches), allowance: orderDays(firstUnactivated), newActivation: false };
  if (!timezone) error('INVALID_PLAN_INPUT', 422);
  const allowance = orderDays(firstUnactivated);
  const start = currentLocalDate(timezone);
  const expires = dueLocalDate(start, allowance);
  const expiryAt = zonedLocalMidnightUtc(expires, timezone);
  const deleteAt = zonedLocalMidnightUtc(dueLocalDate(expires, 14), timezone);
  const activatedAt = nowIso();
  const activationSnapshot = JSON.stringify({
    assessmentId: firstUnactivated.assessment_id,
    matches: parseJson(firstUnactivated.matches, []),
    strongest: firstUnactivated.strongest || 'balanced',
    algorithmVersion: firstUnactivated.algorithm_version || 'legacy-v0',
    dataVersion: firstUnactivated.data_version || 'legacy-v0',
    result: parseJson(firstUnactivated.result_json, firstUnactivated.result_json || null),
    snapshotVersion: 'growth-activation-v1',
  });
  const activation: Activation = {
    user_id: userId,
    source_order_id: firstUnactivated.id,
    original_order_id: firstUnactivated.original_order_id || null,
    source_assessment_id: firstUnactivated.assessment_id,
    source_snapshot_json: activationSnapshot,
    duration_days: allowance,
    timezone,
    start_local_date: start,
    expires_local_date: expires,
    expiry_at: expiryAt,
    delete_at: deleteAt,
    activated_at: activatedAt,
    plan: firstUnactivated.plan,
  };
  const order = orderFromActivation(activation);
  return { order, activation, careers: careerChoices(order.matches), allowance, newActivation: true };
}

async function requireGrowthSession(request: Request) {
  requireGrowthEnabled();
  const session = await requireSession(request);
  if (!session?.userId) error('AUTH_REQUIRED', 401);
  return session as NonNullable<typeof session> & { userId: string };
}

async function rateLimit(userKey: string, actionCode: string, limit: number, seconds: number): Promise<void> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(nowSeconds / seconds) * seconds;
  const row = await database().prepare(`INSERT INTO growth_rate_limits (user_key,action_code,window_start,request_count,updated_at)
    VALUES (?,?,?,1,?) ON CONFLICT(user_key,action_code,window_start) DO UPDATE SET request_count=request_count+1,updated_at=excluded.updated_at
    WHERE request_count < ? RETURNING request_count`).bind(userKey, actionCode, windowStart, nowIso(), limit).first<Row>();
  if (!row) error('REQUEST_RATE_LIMITED', 429);
}

export function idempotencyKey(request: Request): string {
  const key = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(key)) error('IDEMPOTENCY_KEY_REQUIRED', 422);
  return key;
}

async function withIdempotency<T>(request: Request, userId: string, scope: string, payload: unknown, operation: (lease: { scope: string; key: string; token: string }) => Promise<T>): Promise<T> {
  const key = idempotencyKey(request);
  const scoped = `${userId}:${scope}`;
  const hash = await sha256Text(JSON.stringify(payload));
  const existing = await database().prepare('SELECT request_hash,status,response_json,updated_at FROM growth_idempotency_keys WHERE scope=? AND key=?').bind(scoped, key).first<Row>();
  const token = crypto.randomUUID();
  if (existing) {
    if (existing.request_hash !== hash) error('IDEMPOTENCY_KEY_REUSED', 409);
    if (existing.status === 'completed' && existing.response_json) {
      const replay = JSON.parse(String(existing.response_json)) as T;
      if (scope === 'share-create') error('SHARE_TOKEN_NO_LONGER_AVAILABLE', 409);
      return replay;
    }
    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
    const claim = await database().prepare("UPDATE growth_idempotency_keys SET lease_token=?,updated_at=? WHERE scope=? AND key=? AND status='processing' AND updated_at<?")
      .bind(token, nowIso(), scoped, key, staleBefore).run();
    if (Number(claim.meta?.changes || 0) !== 1) error('REQUEST_IN_PROGRESS', 409);
  } else {
    try {
      await database().prepare("INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at) VALUES (?,?,?,?, 'processing',?,?)")
        .bind(scoped, key, hash, token, nowIso(), nowIso()).run();
    } catch {
      error('REQUEST_IN_PROGRESS', 409);
    }
  }
  try { return await operation({ scope: scoped, key, token }); }
  catch (caught) {
    await database().prepare("DELETE FROM growth_idempotency_keys WHERE scope=? AND key=? AND lease_token=? AND status='processing'").bind(scoped, key, token).run();
    throw caught;
  }
}

function finalize(lease: { scope: string; key: string; token: string }, response: unknown, at: string) {
  return database().prepare("UPDATE growth_idempotency_keys SET status='completed',response_json=?,updated_at=? WHERE scope=? AND key=? AND lease_token=?")
    .bind(JSON.stringify(response), at, lease.scope, lease.key, lease.token);
}

function leaseGuard(lease: { scope: string; key: string; token: string }, at: string) {
  return database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_idempotency_keys WHERE scope=? AND key=? AND lease_token=? AND status='processing'
    )`).bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, lease.scope, lease.key, lease.token);
}

function planCasGuard(planId: string, userId: string, version: number, at: string) {
  return database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_action_plans WHERE id=? AND user_id=? AND plan_version=? AND updated_at=?
    )`).bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, planId, userId, version, at);
}

function reviewWriteGuard(reviewId: string, planId: string, version: number, at: string) {
  return database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_weekly_reviews WHERE id=? AND plan_id=? AND version=? AND updated_at=?
    )`).bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, reviewId, planId, version, at);
}

function actionReopenGuard(planId: string, itemId: string, planVersion: number, at: string) {
  return database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_action_items WHERE id=? AND plan_id=? AND plan_version=? AND status='in_progress' AND updated_at=?
    )`).bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, itemId, planId, planVersion, at);
}

function checkinWriteGuard(userId: string, planId: string, itemId: string, key: string, status: string, planVersion: number, at: string) {
  return database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_checkins c JOIN growth_action_items i ON i.id=c.item_id AND i.plan_id=c.plan_id
      WHERE c.user_id=? AND c.plan_id=? AND c.item_id=? AND c.idempotency_key=? AND c.updated_at=?
        AND i.plan_version=? AND i.status=? AND i.updated_at=?
    )`).bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, userId, planId, itemId, key, at, planVersion, status, at);
}

function shareWriteGuard(userId: string, shareId: string, revokedAt: string | null, at: string) {
  const predicate = revokedAt === null ? 'revoked_at IS NULL' : 'revoked_at=?';
  const statement = database().prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
    SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
      SELECT 1 FROM growth_share_events WHERE id=? AND user_id=? AND ${predicate}
    )`);
  return revokedAt === null
    ? statement.bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, shareId, userId)
    : statement.bind(`guard:${crypto.randomUUID()}`, 'guard', at, at, shareId, userId, revokedAt);
}

function audit(userId: string, resourceType: string, resourceId: string, actionCode: string, at: string) {
  return database().prepare("INSERT INTO growth_audit_events (id,user_id,resource_type,resource_id,action_code,outcome_code,created_at) VALUES (?,?,?,?,?,'success',?)")
    .bind(id('growth_audit'), userId, resourceType, resourceId, actionCode, at);
}

function planDto(row: Row): Row {
  return {
    id: String(row.id), targetCareerId: String(row.target_career_id), targetCareerLabel: String(row.target_career_label), durationDays: Number(row.duration_days), cadence: String(row.cadence), timezone: String(row.timezone),
    status: String(row.status), templateVersion: String(row.template_version), planVersion: Number(row.plan_version), startLocalDate: String(row.start_local_date),
    expiresLocalDate: String(row.expires_local_date), createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

async function ownedPlan(userId: string, planId: string): Promise<Row> {
  const row = await database().prepare('SELECT * FROM growth_action_plans WHERE id=? AND user_id=?').bind(planId, userId).first<Row>();
  if (!row) error('PLAN_NOT_FOUND', 404);
  if (['deletion_requested', 'deleted'].includes(String(row.status)) || String(row.delete_at) <= nowIso()) error('GROWTH_DELETED', 410);
  return row;
}

function assertPlanWritable(row: Row): void {
  if (String(row.expiry_at) <= nowIso() || ['completed', 'archived_readonly', 'revoked_locked', 'deletion_requested', 'deleted'].includes(String(row.status))) error('PLAN_READONLY', 423);
}

async function ensureOrderStillActive(userId: string, orderId: string): Promise<void> {
  if (!orderId || (orderId.startsWith('included_') && !(await membership(userId)))) error('GROWTH_ENTITLEMENT_INACTIVE', 403);
  const row = await database().prepare(`SELECT 1 ok FROM orders WHERE user_id=? AND id=? AND status='fulfilled' AND entitlement='active' AND plan IN ('report','resume','report_to_resume_addon') LIMIT 1`).bind(userId, orderId).first<Row>();
  if (!row) error('GROWTH_ENTITLEMENT_INACTIVE', 403);
}

async function metricValues(plan: Row, itemsOverride?: Row[]): Promise<{ snapshotId: string; values: ReturnType<typeof calculateGrowthMetrics>; localDate: string; statement: ReturnType<Db['prepare']> }> {
  const items = itemsOverride || (await database().prepare('SELECT id,status,due_local_date FROM growth_action_items WHERE plan_id=? AND plan_version=? ORDER BY sequence').bind(plan.id, plan.plan_version).all<Row>()).results;
  const localDate = currentLocalDate(String(plan.timezone));
  const dates = (await database().prepare('SELECT DISTINCT local_date FROM growth_checkins WHERE plan_id=?').bind(plan.id).all<Row>()).results.map((row) => String(row.local_date));
  const activeDays = new Set(dates.filter((date) => date <= localDate)).size;
  const start = new Date(`${String(plan.start_local_date)}T00:00:00Z`).getTime();
  const current = new Date(`${localDate}T00:00:00Z`).getTime();
  const eligibleDays = Math.max(1, Math.min(Number(plan.duration_days), Math.floor((current - start) / 86_400_000) + 1));
  const values = calculateGrowthMetrics(items.map((row) => ({ status: String(row.status) as GrowthItemStatus, dueLocalDate: String(row.due_local_date) })), localDate, activeDays, eligibleDays);
  const snapshotId = id('growth_metric');
  const at = nowIso();
  const statement = database().prepare(`INSERT INTO growth_metric_snapshots
    (id,user_id,plan_id,metrics_version,as_of_local_date,action_progress,action_progress_status,momentum,momentum_status,eligible_items,completed_items,active_days,eligible_momentum_days,excluded_paused_days,created_at)
    VALUES (?,?,?,'growth-metrics-v1',?,?,'informational_only',?,'informational_only',?,?,?,?,0,?)`)
    .bind(snapshotId, plan.user_id, plan.id, localDate, values.actionProgress, values.momentum, values.eligibleItems, values.completedItems, values.activeDays, values.eligibleMomentumDays, at);
  return { snapshotId, values, localDate, statement };
}

export async function listGrowthPlans(request: Request) {
  const session = await requireGrowthSession(request);
  await rateLimit(session.userId, 'plans_read', 120, 60);
  const rows = await database().prepare(`SELECT p.* FROM growth_action_plans p JOIN orders o ON o.id=p.source_order_id AND o.user_id=p.user_id
    WHERE p.user_id=? AND o.status='fulfilled' AND o.entitlement='active' AND p.status NOT IN ('deleted','deletion_requested') ORDER BY p.created_at DESC`).bind(session.userId).all<Row>();
  if (rows.results.some(r => String(r.source_order_id).startsWith('included_')) && !await membership(session.userId)) {
    rows.results = rows.results.filter(r => !String(r.source_order_id).startsWith('included_'));
  }
  let context: Awaited<ReturnType<typeof pickGrowthContext>> | null = null;
  try { context = await pickGrowthContext(session.userId); } catch (caught) {
    if (!(caught instanceof GrowthError) || caught.code !== 'GROWTH_ENTITLEMENT_INACTIVE' || !rows.results.length) throw caught;
  }
  return { allowanceDays: context?.allowance || 0, eligibleCareers: context?.careers || [], activation: context?.activation ? { expiresLocalDate: context.activation.expires_local_date } : null, plans: rows.results.map(planDto) };
}

export async function createGrowthPlan(request: Request) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'plan_create', 10, 3600);
  const raw = await growthJson(request);
  const input = normalizeGrowthPlanInput(raw);
  return withIdempotency(request, session.userId, 'plan-create', input, async (lease) => {
    const active = await database().prepare("SELECT id FROM growth_action_plans WHERE user_id=? AND status='active' LIMIT 1").bind(session.userId).first<Row>();
    if (active) error('ACTIVE_PLAN_EXISTS', 409);
    const context = await pickGrowthContext(session.userId, input.timezone, true, input.assessmentId);
    if (!context.activation || input.durationDays > context.allowance) error('GROWTH_DURATION_NOT_ALLOWED', 403);
    if (context.activation.timezone !== input.timezone) error('GROWTH_TIMEZONE_LOCKED', 409);
    const career = context.careers.find((choice) => choice.id === input.targetCareerId);
    if (!career) error('INVALID_PLAN_INPUT', 422);
    const planSourceOrderId = growthPlanSourceOrder(context.order);
    const fallbackActivation = context.newActivation && context.activation
      ? fallbackReportActivation(context.order, context.activation)
      : null;
    if (input.source === 'coach') {
      const checkAt = nowIso();
      const existing = await database().prepare(`SELECT gap.* FROM growth_action_plans gap
        JOIN orders o ON o.id=gap.source_order_id AND o.user_id=gap.user_id
        WHERE gap.user_id=? AND gap.source_order_id=? AND gap.source_assessment_id=? AND gap.target_career_id=?
          AND gap.status='draft' AND gap.template_version='coach-route-v1' AND gap.expiry_at>? AND gap.delete_at>?
          AND o.status='fulfilled' AND o.entitlement='active' ORDER BY gap.created_at DESC LIMIT 1`)
        .bind(session.userId, planSourceOrderId, input.assessmentId, input.targetCareerId, checkAt, checkAt).first<Row>();
      if (existing) {
        const response = { plan: planDto(existing) };
        await finalize(lease, response, nowIso()).run();
        return response;
      }
    }
    const sourceVersion = `${String(context.order.algorithm_version || 'legacy-v0')}:${String(context.order.data_version || 'legacy-v0')}`;
    const coachValuePlan = input.source === 'coach' ? buildCoachValuePlan(input.targetCareerId) : null;
    const sourceSnapshot = { assessmentId: context.order.assessment_id, assessmentVersion: sourceVersion, targetCareer: career, strongestBucket: String(context.order.strongest || 'balanced'), snapshotVersion: 'growth-source-v1', ...(coachValuePlan ? { coachValuePlan } : {}) };
    const resultHash = await sha256Text(JSON.stringify({
      assessmentId: context.order.assessment_id,
      algorithmVersion: context.order.algorithm_version || 'legacy-v0',
      dataVersion: context.order.data_version || 'legacy-v0',
      result: parseJson(context.order.result_json, context.order.result_json || null),
      matches: parseJson(context.order.matches, context.order.matches || null),
      strongest: context.order.strongest || null,
      selectedCareer: career,
      sourceSnapshot,
    }));
    const planId = input.source === 'coach'
      ? `growth_plan_coach_${(await sha256Text(`${session.userId}:${planSourceOrderId}:${input.targetCareerId}:coach-route-v1`)).slice(0, 24)}`
      : id('growth_plan');
    const items = buildGrowthPlanTemplate(input);
    const templateVersion = input.source === 'coach' ? 'coach-route-v1' : 'growth-v1';
    const start = context.activation.start_local_date;
    const planExpires = dueLocalDate(start, input.durationDays);
    const expiryAt = zonedLocalMidnightUtc(planExpires, input.timezone);
    const deleteAt = zonedLocalMidnightUtc(dueLocalDate(planExpires, 14), input.timezone);
    const at = nowIso();
    const response = { plan: { id: planId, targetCareerId: input.targetCareerId, durationDays: input.durationDays, cadence: input.cadence, timezone: input.timezone, targetCareerLabel: career.label, status: 'draft', templateVersion, planVersion: 1, startLocalDate: start, expiresLocalDate: planExpires } };
    const activationStatements = context.newActivation ? [
      ...(fallbackActivation ? [
        database().prepare('INSERT OR IGNORE INTO growth_entitlement_consumptions (user_id,source_order_id,consumed_at) VALUES (?,?,?)')
          .bind(session.userId, fallbackActivation.source_order_id, fallbackActivation.activated_at),
        database().prepare(`INSERT OR IGNORE INTO growth_entitlement_activations
          (user_id,source_order_id,source_assessment_id,source_snapshot_json,duration_days,timezone,start_local_date,expires_local_date,expiry_at,delete_at,activated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(session.userId, fallbackActivation.source_order_id, fallbackActivation.source_assessment_id, fallbackActivation.source_snapshot_json, fallbackActivation.duration_days, fallbackActivation.timezone, fallbackActivation.start_local_date, fallbackActivation.expires_local_date, fallbackActivation.expiry_at, fallbackActivation.delete_at, fallbackActivation.activated_at),
      ] : []),
      database().prepare('INSERT INTO growth_entitlement_consumptions (user_id,source_order_id,consumed_at) VALUES (?,?,?)')
        .bind(session.userId, context.activation.source_order_id, context.activation.activated_at),
      database().prepare(`INSERT INTO growth_entitlement_activations
        (user_id,source_order_id,source_assessment_id,source_snapshot_json,duration_days,timezone,start_local_date,expires_local_date,expiry_at,delete_at,activated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(session.userId, context.activation.source_order_id, context.activation.source_assessment_id, context.activation.source_snapshot_json, context.activation.duration_days, context.activation.timezone, context.activation.start_local_date, context.activation.expires_local_date, context.activation.expiry_at, context.activation.delete_at, context.activation.activated_at),
    ] : [];
    const statements = [
      leaseGuard(lease, at),
      ...activationStatements,
      database().prepare(`INSERT INTO growth_action_plans
        (id,user_id,source_order_id,source_assessment_id,source_assessment_version,source_assessment_hash,source_snapshot_json,target_career_id,target_career_label,duration_days,cadence,timezone,status,template_version,plan_version,start_local_date,expires_local_date,expiry_at,delete_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'draft',?,1,?,?,?,?,?,?)`)
        .bind(planId, session.userId, planSourceOrderId, context.order.assessment_id, sourceVersion, resultHash, JSON.stringify(sourceSnapshot), input.targetCareerId, career.label, input.durationDays, input.cadence, input.timezone, templateVersion, start, planExpires, expiryAt, deleteAt, at, at),
      ...items.map((item) => database().prepare("INSERT INTO growth_action_items (id,plan_id,sequence,phase,title,rationale_code,due_local_date,status,evidence_policy,plan_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'not_started','private_optional',1,?,?)")
        .bind(id('growth_item'), planId, item.sequence, item.phase, item.title, item.rationaleCode, dueLocalDate(start, item.dueDayOffset), at, at)),
      audit(session.userId, 'plan', planId, 'plan_created', at),
      finalize(lease, response, at),
    ];
    await database().batch(statements);
    return response;
  });
}

export async function getGrowthPlan(request: Request, planId: string) {
  const session = await requireGrowthSession(request);
  await rateLimit(session.userId, 'plan_read', 120, 60);
  const plan = await ownedPlan(session.userId, planId);
  await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
  const items = await database().prepare('SELECT id,sequence,phase,title,rationale_code,due_local_date,status,plan_version FROM growth_action_items WHERE plan_id=? AND plan_version=? ORDER BY sequence').bind(planId, plan.plan_version).all<Row>();
  const reviews = await database().prepare('SELECT id,week_index,week_start,submitted_at,completed_actions,obstacle_tags_json,private_reflection,next_action_id,version FROM growth_weekly_reviews WHERE plan_id=? ORDER BY week_index DESC').bind(planId).all<Row>();
  const checkins = await database().prepare('SELECT id,item_id,local_date,action_type,obstacle_code,private_note,occurred_at FROM growth_checkins WHERE plan_id=? AND user_id=? ORDER BY local_date DESC, occurred_at DESC LIMIT 120').bind(planId, session.userId).all<Row>();
  const achievements = await database().prepare('SELECT badge_code,earned_at FROM growth_achievements WHERE plan_id=? AND user_id=? AND revoked_at IS NULL ORDER BY earned_at').bind(planId, session.userId).all<Row>();
  const shares = await database().prepare('SELECT id,plan_id,channel,created_at,expires_at,revoked_at,snapshot_json FROM growth_share_events WHERE plan_id=? AND user_id=? ORDER BY created_at DESC LIMIT 50').bind(planId, session.userId).all<Row>();
  const localDate = currentLocalDate(String(plan.timezone));
  const sourceSnapshot = parseJson<Row>(plan.source_snapshot_json, {});
  const coachValuePlan = String(plan.template_version) === 'coach-route-v1' ? storedCoachValuePlan(sourceSnapshot.coachValuePlan) : null;
  const latestMetric = await database().prepare('SELECT * FROM growth_metric_snapshots WHERE plan_id=? AND as_of_local_date=? ORDER BY created_at DESC LIMIT 1').bind(planId, localDate).first<Row>();
  let metric: Row | ReturnType<typeof calculateGrowthMetrics>;
  if (latestMetric) metric = latestMetric;
  else {
    const calculated = await metricValues(plan, items.results);
    await calculated.statement.run();
    metric = calculated.values;
  }
  return {
    plan: planDto(plan),
    items: items.results.map((row) => ({ id: row.id, sequence: row.sequence, phase: row.phase, title: row.title, rationaleCode: row.rationale_code, dueLocalDate: row.due_local_date, status: row.status, planVersion: row.plan_version })),
    ...(coachValuePlan ? { coachValuePlan } : {}),
    currentLocalDate: localDate,
    checkins: checkins.results.map((row) => ({ id: row.id, itemId: row.item_id, localDate: row.local_date, status: row.action_type, obstacleCode: row.obstacle_code || null, privateNote: row.private_note || '', occurredAt: row.occurred_at })),
    reviews: reviews.results.map((row) => ({ id: row.id, weekIndex: row.week_index, weekStart: row.week_start, submittedAt: row.submitted_at, completedActions: row.completed_actions, obstacleTags: parseJson(row.obstacle_tags_json, []), privateReflection: row.private_reflection, nextActionId: row.next_action_id, version: row.version })),
    achievements: achievements.results.map((row) => ({ badgeCode: row.badge_code, earnedAt: row.earned_at })),
    shares: shares.results.map((row) => ({ id: row.id, planId: row.plan_id, channel: row.channel, createdAt: row.created_at, expiresAt: row.expires_at, revokedAt: row.revoked_at || null, snapshot: storedSafeShareSnapshot(parseJson(row.snapshot_json, {})) })),
    metrics: latestMetric ? { actionProgress: Number(latestMetric.action_progress), momentum: Number(latestMetric.momentum), activeDays: Number(latestMetric.active_days), eligibleMomentumDays: Number(latestMetric.eligible_momentum_days), completedItems: Number(latestMetric.completed_items), eligibleItems: Number(latestMetric.eligible_items) } : metric,
  };
}

export async function updateGrowthPlan(request: Request, planId: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'plan_update', 30, 3600);
  const body = await growthJson(request);
  const version = Number(request.headers.get('if-match'));
  if (!Number.isInteger(version) || version < 1) error('PLAN_VERSION_REQUIRED', 428);
  return withIdempotency(request, session.userId, `plan-update:${planId}`, body, async (lease) => {
    const plan = await ownedPlan(session.userId, planId);
    assertPlanWritable(plan);
    await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
    if (Number(plan.plan_version) !== version) error('PLAN_VERSION_CONFLICT', 409);
    const next = validatePlanTransition(String(plan.status) as GrowthPlanStatus, String(body.status) as GrowthPlanStatus);
    if (next === 'active') {
      const active = await database().prepare("SELECT id FROM growth_action_plans WHERE user_id=? AND status='active' AND id<>? LIMIT 1").bind(session.userId, planId).first<Row>();
      if (active) error('ACTIVE_PLAN_EXISTS', 409);
    }
    if (next === 'completed') {
      const criteria = await database().prepare(`SELECT COUNT(*) total,
        SUM(CASE WHEN status='done' THEN 1 ELSE 0 END) done FROM growth_action_items WHERE plan_id=? AND plan_version=?`).bind(planId, version).first<Row>();
      if (!criteria || Number(criteria.total) === 0 || Number(criteria.done) !== Number(criteria.total)) error('PLAN_COMPLETION_CRITERIA_NOT_MET', 422);
    }
    const at = nowIso();
    const response = { plan: { ...planDto(plan), status: next, planVersion: version + 1, updatedAt: at } };
    const metric = await metricValues(plan);
    const casStatement = database().prepare(`UPDATE growth_action_plans SET status=?,plan_version=plan_version+1,started_at=CASE WHEN ?='active' AND started_at IS NULL THEN ? ELSE started_at END,completed_at=CASE WHEN ?='completed' THEN ? ELSE completed_at END,updated_at=? WHERE id=? AND user_id=? AND plan_version=?`).bind(next, next, at, next, at, at, planId, session.userId, version);
    const statements = [
      leaseGuard(lease, at),
      casStatement,
      planCasGuard(planId, session.userId, version + 1, at),
      database().prepare('UPDATE growth_action_items SET plan_version=?,updated_at=? WHERE plan_id=? AND plan_version=?').bind(version + 1, at, planId, version),
      metric.statement,
    ];
    if (next === 'completed') {
      const badge = Number(plan.duration_days) === 90 ? 'plan_90_complete' : 'plan_30_complete';
      statements.push(database().prepare("INSERT OR IGNORE INTO growth_achievements (id,user_id,plan_id,badge_code,criteria_version,awarded_from_metric_snapshot_id,earned_at) VALUES (?,?,?,?, 'growth-achievement-v1',?,?)").bind(id('growth_badge'), session.userId, planId, badge, metric.snapshotId, at));
    }
    statements.push(audit(session.userId, 'plan', planId, `plan_${next}`, at), finalize(lease, response, at));
    try {
      const results = await database().batch(statements);
      if (Number(results[1]?.meta?.changes || 0) !== 1) error('PLAN_VERSION_CONFLICT', 409);
    } catch (caught) {
      const currentLease = await database().prepare("SELECT 1 ok FROM growth_idempotency_keys WHERE scope=? AND key=? AND lease_token=? AND status='processing'").bind(lease.scope, lease.key, lease.token).first<Row>();
      if (!currentLease) error('REQUEST_IN_PROGRESS', 409);
      const current = await database().prepare('SELECT plan_version FROM growth_action_plans WHERE id=? AND user_id=?').bind(planId, session.userId).first<Row>();
      if (current && Number(current.plan_version) !== version) error('PLAN_VERSION_CONFLICT', 409);
      if (next === 'active') {
        const concurrentActive = await database().prepare("SELECT id FROM growth_action_plans WHERE user_id=? AND status='active' AND id<>? LIMIT 1").bind(session.userId, planId).first<Row>();
        if (concurrentActive) error('ACTIVE_PLAN_EXISTS', 409);
      }
      throw caught;
    }
    return response;
  });
}

export async function reopenGrowthAction(request: Request, planId: string, itemId: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'action_reopen', 60, 3600);
  const body = await growthJson(request);
  if (body.confirmed !== true) error('REOPEN_CONFIRMATION_REQUIRED', 422);
  return withIdempotency(request, session.userId, `reopen:${planId}:${itemId}`, body, async (lease) => {
    const plan = await ownedPlan(session.userId, planId);
    assertPlanWritable(plan);
    await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
    if (plan.status !== 'active') error('PLAN_NOT_ACTIVE', 423);
    const item = await database().prepare('SELECT * FROM growth_action_items WHERE id=? AND plan_id=? AND plan_version=?').bind(itemId, planId, plan.plan_version).first<Row>();
    if (!item) error('ACTION_NOT_FOUND', 404);
    const transition = validateReopenTransition(String(item.status) as GrowthItemStatus);
    const localDate = currentLocalDate(String(plan.timezone));
    const at = nowIso();
    const existingDates = (await database().prepare('SELECT DISTINCT local_date FROM growth_checkins WHERE plan_id=?').bind(planId).all<Row>()).results.map((row) => String(row.local_date));
    const items = (await database().prepare('SELECT id,status,due_local_date FROM growth_action_items WHERE plan_id=? AND plan_version=?').bind(planId, plan.plan_version).all<Row>()).results.map((row) => row.id === itemId ? { ...row, status: transition.status } : row);
    const localStart = new Date(`${String(plan.start_local_date)}T00:00:00Z`).getTime();
    const localNow = new Date(`${localDate}T00:00:00Z`).getTime();
    const eligibleDays = Math.max(1, Math.min(Number(plan.duration_days), Math.floor((localNow - localStart) / 86_400_000) + 1));
    const values = calculateGrowthMetrics(items.map((row) => ({ status: String(row.status) as GrowthItemStatus, dueLocalDate: String(row.due_local_date) })), localDate, new Set(existingDates).size, eligibleDays);
    const snapshotId = id('growth_metric');
    const response = { item: { id: itemId, planId, status: transition.status, updatedAt: at }, metrics: values };
    const results = await database().batch([
      leaseGuard(lease, at),
      database().prepare("UPDATE growth_action_items SET status='in_progress',updated_at=? WHERE id=? AND plan_id=? AND plan_version=? AND status IN ('done','skipped')").bind(at, itemId, planId, plan.plan_version),
      actionReopenGuard(planId, itemId, Number(plan.plan_version), at),
      database().prepare(`INSERT INTO growth_metric_snapshots (id,user_id,plan_id,metrics_version,as_of_local_date,action_progress,action_progress_status,momentum,momentum_status,eligible_items,completed_items,active_days,eligible_momentum_days,excluded_paused_days,created_at)
        VALUES (?,?,?,'growth-metrics-v1',?,?,'informational_only',?,'informational_only',?,?,?,?,0,?)`).bind(snapshotId, session.userId, planId, localDate, values.actionProgress, values.momentum, values.eligibleItems, values.completedItems, values.activeDays, values.eligibleMomentumDays, at),
      audit(session.userId, 'growth_action', itemId, 'action_reopened', at),
      finalize(lease, response, at),
    ]);
    if (Number(results[1]?.meta?.changes || 0) !== 1) error('ACTION_REOPEN_CONFLICT', 409);
    return response;
  });
}

export async function createGrowthCheckin(request: Request, planId: string, itemId: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'checkin_write', 120, 3600);
  const body = await growthJson(request);
  return withIdempotency(request, session.userId, `checkin:${planId}:${itemId}`, body, async (lease) => {
    const plan = await ownedPlan(session.userId, planId);
    assertPlanWritable(plan);
    await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
    if (plan.status !== 'active') error('PLAN_NOT_ACTIVE', 423);
    const item = await database().prepare('SELECT * FROM growth_action_items WHERE id=? AND plan_id=? AND plan_version=?').bind(itemId, planId, plan.plan_version).first<Row>();
    if (!item) error('ACTION_NOT_FOUND', 404);
    const transition = validateItemTransition(String(item.status) as GrowthItemStatus, body, currentLocalDate(String(plan.timezone)));
    const obstacle = body.obstacleCode == null || body.obstacleCode === '' ? null : String(body.obstacleCode);
    const note = body.privateNote == null ? '' : String(body.privateNote);
    if (obstacle && !OBSTACLES.includes(obstacle as typeof OBSTACLES[number])) error('INVALID_CHECKIN_INPUT', 422);
    if (note.length > 280) error('INVALID_CHECKIN_INPUT', 422);
    const localDate = currentLocalDate(String(plan.timezone));
    const at = nowIso();
    const persistedId = `growth_checkin_${(await sha256Text(`${session.userId}:${planId}:${itemId}:${localDate}`)).slice(0, 32)}`;
    const proposedCheckinId = persistedId;
    const existingDates = (await database().prepare('SELECT DISTINCT local_date FROM growth_checkins WHERE plan_id=?').bind(planId).all<Row>()).results.map((row) => String(row.local_date));
    const items = (await database().prepare('SELECT id,status,due_local_date FROM growth_action_items WHERE plan_id=? AND plan_version=?').bind(planId, plan.plan_version).all<Row>()).results.map((row) => row.id === itemId ? { ...row, status: transition.status } : row);
    if (!existingDates.includes(localDate)) existingDates.push(localDate);
    const localStart = new Date(`${String(plan.start_local_date)}T00:00:00Z`).getTime();
    const localNow = new Date(`${localDate}T00:00:00Z`).getTime();
    const eligibleDays = Math.max(1, Math.min(Number(plan.duration_days), Math.floor((localNow - localStart) / 86_400_000) + 1));
    const values = calculateGrowthMetrics(items.map((row) => ({ status: String(row.status) as GrowthItemStatus, dueLocalDate: String(row.due_local_date) })), localDate, new Set(existingDates).size, eligibleDays);
    const snapshotId = id('growth_metric');
    const key = idempotencyKey(request);
    const expectedStatus = String(item.status);
    const response = { checkin: { id: persistedId, planId, itemId, localDate, status: transition.status, obstacleCode: obstacle, privateNote: note, occurredAt: at }, metrics: values };
    const results = await database().batch([
      leaseGuard(lease, at),
      database().prepare(`INSERT INTO growth_checkins (id,user_id,plan_id,item_id,local_date,timezone,action_type,obstacle_code,private_note,idempotency_key,occurred_at,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM growth_action_items WHERE id=? AND plan_id=? AND plan_version=? AND status=?)
        ON CONFLICT(user_id,plan_id,item_id,local_date) DO UPDATE SET action_type=excluded.action_type,obstacle_code=excluded.obstacle_code,private_note=excluded.private_note,idempotency_key=excluded.idempotency_key,occurred_at=excluded.occurred_at,updated_at=excluded.updated_at
        RETURNING id`)
        .bind(proposedCheckinId, session.userId, planId, itemId, localDate, plan.timezone, transition.status, obstacle, note, key, at, at, at, itemId, planId, plan.plan_version, expectedStatus),
      database().prepare('UPDATE growth_action_items SET status=?,updated_at=? WHERE id=? AND plan_id=? AND plan_version=? AND status=?').bind(transition.status, at, itemId, planId, plan.plan_version, expectedStatus),
      checkinWriteGuard(session.userId, planId, itemId, key, transition.status, Number(plan.plan_version), at),
      database().prepare(`INSERT INTO growth_metric_snapshots (id,user_id,plan_id,metrics_version,as_of_local_date,action_progress,action_progress_status,momentum,momentum_status,eligible_items,completed_items,active_days,eligible_momentum_days,excluded_paused_days,created_at)
        VALUES (?,?,?,'growth-metrics-v1',?,?,'informational_only',?,'informational_only',?,?,?,?,0,?)`).bind(snapshotId, session.userId, planId, localDate, values.actionProgress, values.momentum, values.eligibleItems, values.completedItems, values.activeDays, values.eligibleMomentumDays, at),
      database().prepare("INSERT OR IGNORE INTO growth_achievements (id,user_id,plan_id,badge_code,criteria_version,awarded_from_metric_snapshot_id,earned_at) VALUES (?,?,?,'first_checkin','growth-achievement-v1',?,?)").bind(id('growth_badge'), session.userId, planId, snapshotId, at),
      audit(session.userId, 'checkin', persistedId, 'checkin_saved', at),
      finalize(lease, response, at),
    ]);
    const returnedId = String(results[1]?.results?.[0]?.id || '');
    if (!returnedId || returnedId !== persistedId || Number(results[2]?.meta?.changes || 0) !== 1) error('CHECKIN_VERSION_CONFLICT', 409);
    return response;
  });
}

export async function createGrowthReview(request: Request, planId: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'review_write', 30, 3600);
  const body = await growthJson(request);
  return withIdempotency(request, session.userId, `review:${planId}`, body, async (lease) => {
    const plan = await ownedPlan(session.userId, planId);
    assertPlanWritable(plan);
    await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
    if (plan.status !== 'active') error('PLAN_NOT_ACTIVE', 423);
    const weekStart = String(body.weekStart || '');
    if (!canonicalDate(weekStart)) error('INVALID_REVIEW_INPUT', 422);
    const startMs = new Date(`${String(plan.start_local_date)}T00:00:00Z`).getTime();
    const weekMs = new Date(`${weekStart}T00:00:00Z`).getTime();
    const dayDifference = (weekMs - startMs) / 86_400_000;
    const weekIndex = dayDifference / 7 + 1;
    const localToday = currentLocalDate(String(plan.timezone));
    const completedActions = String(body.completedActions || '').trim();
    if (Array.isArray(body.obstacleTags) && body.obstacleTags.length > REVIEW_OBSTACLES.length) error('INVALID_REVIEW_INPUT', 422);
    const obstacleTags = Array.isArray(body.obstacleTags) ? [...new Set(body.obstacleTags.map(String))] : [];
    const privateReflection = String(body.privateReflection || '').trim();
    const nextActionId = String(body.nextActionId || '');
    const confirmed = body.confirmed === true;
    if (!Number.isInteger(weekIndex) || weekIndex < 1 || weekStart > localToday || weekStart >= String(plan.expires_local_date)
      || !completedActions || completedActions.length > 500 || privateReflection.length > 500 || !confirmed
      || obstacleTags.some((tag) => !REVIEW_OBSTACLES.includes(tag as typeof REVIEW_OBSTACLES[number]))) error('INVALID_REVIEW_INPUT', 422);
    const nextAction = await database().prepare('SELECT id FROM growth_action_items WHERE id=? AND plan_id=? AND plan_version=?').bind(nextActionId, planId, plan.plan_version).first<Row>();
    if (!nextAction) error('INVALID_REVIEW_INPUT', 422);
    const existing = await database().prepare('SELECT id,version FROM growth_weekly_reviews WHERE plan_id=? AND week_index=?').bind(planId, weekIndex).first<Row>();
    const expectedVersion = Number(body.version || 0);
    if (existing && Number(existing.version) !== expectedVersion) error('REVIEW_VERSION_CONFLICT', 409);
    const reviewId = existing ? String(existing.id) : id('growth_review');
    const nextVersion = existing ? Number(existing.version) + 1 : 1;
    const at = nowIso();
    const metric = await metricValues(plan);
    const response = { review: { id: reviewId, planId, weekIndex, weekStart, completedActions, obstacleTags, privateReflection, nextActionId, submittedAt: at, version: nextVersion } };
    const reviewStatement = existing
      ? database().prepare('UPDATE growth_weekly_reviews SET completed_actions=?,obstacle_tags_json=?,private_reflection=?,next_action_id=?,confirmed=1,submitted_at=?,version=version+1,updated_at=? WHERE id=? AND plan_id=? AND version=?').bind(completedActions, JSON.stringify(obstacleTags), privateReflection, nextActionId, at, at, reviewId, planId, expectedVersion)
      : database().prepare('INSERT INTO growth_weekly_reviews (id,plan_id,user_id,week_index,week_start,completed_actions,obstacle_tags_json,private_reflection,next_action_id,confirmed,submitted_at,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,1,?,?)').bind(reviewId, planId, session.userId, weekIndex, weekStart, completedActions, JSON.stringify(obstacleTags), privateReflection, nextActionId, at, at, at);
    try {
      const results = await database().batch([
        leaseGuard(lease, at),
        reviewStatement,
        reviewWriteGuard(reviewId, planId, nextVersion, at),
        metric.statement,
        database().prepare("INSERT OR IGNORE INTO growth_achievements (id,user_id,plan_id,badge_code,criteria_version,awarded_from_metric_snapshot_id,earned_at) VALUES (?,?,?,'first_week_review','growth-achievement-v1',?,?)").bind(id('growth_badge'), session.userId, planId, metric.snapshotId, at),
        audit(session.userId, 'weekly_review', reviewId, existing ? 'review_updated' : 'review_created', at),
        finalize(lease, response, at),
      ]);
      if (Number(results[1]?.meta?.changes || 0) !== 1) error('REVIEW_VERSION_CONFLICT', 409);
    } catch (caught) {
      const currentLease = await database().prepare("SELECT 1 ok FROM growth_idempotency_keys WHERE scope=? AND key=? AND lease_token=? AND status='processing'").bind(lease.scope, lease.key, lease.token).first<Row>();
      if (!currentLease) error('REQUEST_IN_PROGRESS', 409);
      const current = await database().prepare('SELECT version FROM growth_weekly_reviews WHERE plan_id=? AND week_index=?').bind(planId, weekIndex).first<Row>();
      if (current && (!existing || Number(current.version) !== expectedVersion)) error('REVIEW_VERSION_CONFLICT', 409);
      throw caught;
    }
    return response;
  });
}

export async function listGrowthLibrary(request: Request, kind: 'career' | 'interview') {
  const session = await requireGrowthSession(request);
  await rateLimit(session.userId, `${kind}_library_read`, 120, 60);
  const context = await pickGrowthContext(session.userId);
  const states = await database().prepare('SELECT target_id,saved_at,completed_at FROM growth_library_status WHERE user_id=? AND target_type=?').bind(session.userId, kind).all<Row>();
  const stateMap = new Map(states.results.map((row) => [String(row.target_id), row]));
  if (kind === 'interview') {
    const rows = await listEligibleInterviewCatalogItems(database());
    const items = rows.map((row) => ({
      id: String(row.id),
      slug: row.slug,
      version: Number(row.version),
      title: row.title,
      type: String(row.interview_type),
      summary: row.intent,
      careerTags: parseJson<string[]>(row.career_tags_json, []).slice(0, 20),
      skillTags: parseJson<unknown[]>(row.competency_tags_json, []).slice(0, 20),
      intent: row.intent,
      structure: row.structure,
      evidencePrompts: parseJson<unknown[]>(row.evidence_prompts_json, []).slice(0, 20),
      pitfalls: parseJson<unknown[]>(row.pitfalls_json, []).slice(0, 20),
      reviewedAt: row.reviewed_at,
      publishedAt: row.published_at,
      saved: Boolean(stateMap.get(String(row.id))?.saved_at),
      completed: Boolean(stateMap.get(String(row.id))?.completed_at),
    }));
    const selectedPlan = await database().prepare(`SELECT target_career_id,target_career_label FROM growth_action_plans
      WHERE user_id=? AND status NOT IN ('deleted','deletion_requested')
      ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END,updated_at DESC LIMIT 1`)
      .bind(session.userId).first<Row>();
    const direction = selectedPlan ? {
      id: String(selectedPlan.target_career_id),
      label: String(selectedPlan.target_career_label),
    } : context.careers[0] || { id: 'all-careers', label: 'All careers' };
    const recommendations = buildInterviewRecommendations(items, direction.id);
    const recent = await database().prepare(`SELECT p.id,p.catalog_item_id,p.status,p.updated_at,e.title
      FROM private_interview_practices p
      LEFT JOIN interview_catalog_entries e ON e.id=p.catalog_item_id AND e.version=p.catalog_item_version
      WHERE p.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>?
      ORDER BY p.updated_at DESC LIMIT 3`).bind(session.userId, nowIso()).all<Row>();
    return {
      items,
      personalization: {
        careerDirectionId: direction.id,
        careerDirectionLabel: direction.label,
        matchType: recommendations.matchType,
        recommendedItemIds: recommendations.itemIds,
      },
      progress: { completed: items.filter((item) => item.completed).length, total: items.length },
      recentPractices: recent.results.map((row) => ({
        id: row.id,
        catalogItemId: row.catalog_item_id,
        title: row.title || 'Private interview practice',
        status: row.status,
        updatedAt: row.updated_at,
      })),
    };
  }
  const rows = await database().prepare(`SELECT * FROM growth_career_content WHERE review_status IN ('reviewed','updated') AND published_at IS NOT NULL AND reviewed_at IS NOT NULL AND next_review_at > ? AND offline_at IS NULL ORDER BY sort_order,id`).bind(nowIso().slice(0, 10)).all<Row>();
  return { items: rows.results.filter((row) => !row.source_url || safeExternalUrl(row.source_url)).map((row) => ({
    id: row.id, slug: row.slug, title: row.title, type: row.type, summary: row.summary,
    careerTags: parseJson<unknown[]>(row.career_tags_json, []).slice(0, 20), skillTags: parseJson<unknown[]>(row.skill_tags_json, []).slice(0, 20),
    sourceUrl: safeExternalUrl(row.source_url), sourceName: row.source_name || null,
    sourceRights: row.license_attribution_note,
    reviewStatus: row.review_status, publishedAt: row.published_at, reviewedAt: row.reviewed_at, nextReviewAt: row.next_review_at,
    intent: row.intent || null, structure: row.structure || null, example: row.example || null,
    pitfalls: row.pitfalls ? parseJson(row.pitfalls, []) : [], followups: row.followups ? parseJson(row.followups, []) : [],
    saved: Boolean(stateMap.get(String(row.id))?.saved_at), completed: Boolean(stateMap.get(String(row.id))?.completed_at),
  })) };
}

export async function updateGrowthLibraryStatus(request: Request, kind: 'career' | 'interview', requestedItemId?: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'library_write', 120, 3600);
  const body = await growthJson(request);
  const itemId = requestedItemId || String(body.itemId || '');
  const saved = body.saved === true;
  const completed = body.completed === true;
  return withIdempotency(request, session.userId, `library:${kind}:${itemId}`, { saved, completed }, async (lease) => {
    await pickGrowthContext(session.userId);
    let item: Row | null;
    if (kind === 'interview') {
      item = await getEligibleInterviewCatalogItem(database(), itemId);
    } else {
      item = await database().prepare(`SELECT id FROM growth_career_content WHERE id=? AND review_status IN ('reviewed','updated') AND published_at IS NOT NULL AND next_review_at > ? AND offline_at IS NULL`).bind(itemId, nowIso().slice(0, 10)).first<Row>();
    }
    if (!item) error('LIBRARY_ITEM_NOT_FOUND', 404);
    const at = nowIso();
    const response = { itemId, kind, saved, completed };
    await database().batch([
      leaseGuard(lease, at),
      database().prepare(`INSERT INTO growth_library_status (id,user_id,target_type,target_id,saved_at,completed_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(user_id,target_type,target_id) DO UPDATE SET saved_at=excluded.saved_at,completed_at=excluded.completed_at,updated_at=excluded.updated_at`)
        .bind(id('growth_library_state'), session.userId, kind, itemId, saved ? at : null, completed ? at : null, at, at),
      audit(session.userId, `${kind}_library`, itemId, 'private_state_updated', at),
      finalize(lease, response, at),
    ]);
    return response;
  });
}

function completionBand(progress: number): SafeShareSnapshot['completionBand'] {
  if (progress >= 100) return 'complete';
  if (progress >= 60) return 'steady';
  if (progress >= 20) return 'building';
  return 'started';
}

export async function createGrowthShare(request: Request) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'share_create', 5, 3600);
  const body = await growthJson(request);
  return withIdempotency(request, session.userId, 'share-create', body, async (lease) => {
    if (body.confirmed !== true || body.previewConfirmationVersion !== 'growth-share-preview-v1') error('SHARE_CONFIRMATION_REQUIRED', 422);
    const planId = String(body.planId || '');
    if (Array.isArray(body.fields) && body.fields.length > 2) error('UNSAFE_SHARE_FIELD', 422);
    const fields = Array.isArray(body.fields) ? [...new Set(body.fields.map(String))] : [];
    const allowed = ['planDuration', 'achievementCode', 'completionBand'];
    const selectedMetricCount = Number(fields.includes('achievementCode')) + Number(fields.includes('completionBand'));
    if (!fields.includes('planDuration') || selectedMetricCount !== 1 || fields.some((field) => !allowed.includes(field))) error('UNSAFE_SHARE_FIELD', 422);
    const channel = String(body.channel || 'link');
    if (!['link', 'web_share', 'linkedin', 'x', 'facebook', 'reddit'].includes(channel)) error('UNSAFE_SHARE_FIELD', 422);
    const plan = await ownedPlan(session.userId, planId);
    await ensureOrderStillActive(session.userId, String(plan.source_order_id || ''));
    const completedPlan = String(plan.status) === 'completed';
    if (!completedPlan) assertPlanWritable(plan);
    const achievementCode = fields.includes('achievementCode') ? String(body.achievementCode || '') : '';
    if (achievementCode) {
      const ownedBadge = await database().prepare('SELECT 1 ok FROM growth_achievements WHERE user_id=? AND plan_id=? AND badge_code=? AND revoked_at IS NULL').bind(session.userId, planId, achievementCode).first<Row>();
      if (!ownedBadge) error('UNSAFE_SHARE_FIELD', 422);
    }
    const completionBadge = Number(plan.duration_days) === 90 ? 'plan_90_complete' : 'plan_30_complete';
    if (completedPlan && achievementCode !== completionBadge) error('PLAN_READONLY', 423);
    const metric = await database().prepare('SELECT action_progress FROM growth_metric_snapshots WHERE plan_id=? ORDER BY created_at DESC LIMIT 1').bind(planId).first<Row>();
    const snapshot = safeShareSnapshot({
      displayNameMode: 'anonymous',
      planDuration: Number(plan.duration_days),
      ...(achievementCode ? { achievementCode } : {}),
      ...(fields.includes('completionBand') ? { completionBand: completionBand(Number(metric?.action_progress || 0)) } : {}),
    });
    const token = `${crypto.randomUUID().replaceAll('-', '')}${crypto.randomUUID().replaceAll('-', '')}`;
    const tokenHash = await sha256Text(token);
    const shareId = id('growth_share');
    const at = nowIso();
    const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const response = { share: { id: shareId, token, url: `/growth/share/${token}`, expiresAt, snapshot } };
    // The raw bearer token is returned once. Idempotency storage keeps only a safe replay receipt.
    const storedResponse = { share: { id: shareId, expiresAt, snapshot, tokenAvailable: false } };
    try {
      const insertResults = await database().batch([
        leaseGuard(lease, at),
        database().prepare("UPDATE growth_share_events SET revoked_at=?,purge_status='not_required' WHERE user_id=? AND revoked_at IS NULL AND expires_at<=?").bind(at, session.userId, at),
        database().prepare('UPDATE growth_action_plans SET delete_at=CASE WHEN delete_at<? THEN ? ELSE delete_at END,updated_at=? WHERE id=? AND user_id=?').bind(expiresAt, expiresAt, at, planId, session.userId),
        database().prepare(`INSERT INTO growth_share_events (id,user_id,plan_id,share_token_hash,card_schema_version,channel,allowed_fields_json,snapshot_json,preview_confirmation_version,created_at,expires_at,share_slot,purge_status)
          SELECT ?,?,?,?,'growth-share-v1',?,?,?,'growth-share-preview-v1',?,?,slot,'not_required'
          FROM (SELECT 1 slot UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5)
          WHERE NOT EXISTS (SELECT 1 FROM growth_share_events active WHERE active.user_id=? AND active.share_slot=slot AND active.revoked_at IS NULL)
          ORDER BY slot LIMIT 1`).bind(shareId, session.userId, planId, tokenHash, channel, JSON.stringify(fields), JSON.stringify(snapshot), at, expiresAt, session.userId),
        shareWriteGuard(session.userId, shareId, null, at),
        audit(session.userId, 'share', shareId, 'share_created', at),
        finalize(lease, storedResponse, at),
      ]);
      if (Number(insertResults[3]?.meta?.changes || 0) !== 1) error('ACTIVE_SHARE_LIMIT_REACHED', 409);
    } catch (caught) {
      const currentLease = await database().prepare("SELECT 1 ok FROM growth_idempotency_keys WHERE scope=? AND key=? AND lease_token=? AND status='processing'").bind(lease.scope, lease.key, lease.token).first<Row>();
      if (!currentLease) error('REQUEST_IN_PROGRESS', 409);
      const count = await database().prepare('SELECT COUNT(*) count FROM growth_share_events WHERE user_id=? AND revoked_at IS NULL AND expires_at>?').bind(session.userId, at).first<Row>();
      if (Number(count?.count || 0) >= 5) error('ACTIVE_SHARE_LIMIT_REACHED', 409);
      throw caught;
    }
    return response;
  });
}

export async function listGrowthShares(request: Request) {
  const session = await requireGrowthSession(request);
  await rateLimit(session.userId, 'share_list', 60, 60);
  const rows = await database().prepare(`SELECT id,plan_id,channel,created_at,expires_at,revoked_at,snapshot_json
    FROM growth_share_events WHERE user_id=? ORDER BY created_at DESC LIMIT 50`).bind(session.userId).all<Row>();
  return { shares: rows.results.map((row) => ({
    id: row.id, planId: row.plan_id, channel: row.channel, createdAt: row.created_at, expiresAt: row.expires_at,
    revokedAt: row.revoked_at || null, snapshot: storedSafeShareSnapshot(parseJson(row.snapshot_json, {})),
  })) };
}

export async function getGrowthShare(request: Request, token: string) {
  requireGrowthEnabled();
  if (!/^[A-Za-z0-9_-]{32,160}$/.test(token)) error('SHARE_NOT_FOUND', 404);
  const cloudflareRequest = request as Request & { cf?: unknown };
  const clientIp = cloudflareRequest.cf ? request.headers.get('cf-connecting-ip')?.trim() : null;
  if (clientIp && clientIp.length <= 64 && /^[0-9a-fA-F:.]+$/.test(clientIp)) {
    await rateLimit(`share-ip:${(await sha256Text(clientIp)).slice(0, 24)}`, 'share_read', 120, 60);
  } else {
    // Fail closed to a conservative shared bucket when the trusted edge identity is unavailable.
    await rateLimit('public-share-no-trusted-ip', 'share_read', 600, 60);
  }
  const hash = await sha256Text(token);
  const row = await database().prepare(`SELECT s.snapshot_json,s.expires_at,s.revoked_at FROM growth_share_events s
    JOIN growth_action_plans p ON p.id=s.plan_id AND p.user_id=s.user_id
    JOIN orders o ON o.id=p.source_order_id AND o.user_id=p.user_id AND o.status='fulfilled' AND o.entitlement='active'
    WHERE s.share_token_hash=?`).bind(hash).first<Row>();
  if (!row) error('SHARE_NOT_FOUND', 404);
  if (row.revoked_at) error('SHARE_REVOKED', 410);
  if (String(row.expires_at) <= nowIso()) error('SHARE_EXPIRED', 410);
  return { card: storedSafeShareSnapshot(parseJson(row.snapshot_json, {})), expiresAt: row.expires_at };
}

export async function revokeGrowthShare(request: Request, shareId: string) {
  const session = await requireGrowthSession(request);
  assertMutableGrowthRequest(request);
  await rateLimit(session.userId, 'share_revoke', 30, 3600);
  return withIdempotency(request, session.userId, `share-revoke:${shareId}`, { shareId }, async (lease) => {
    const row = await database().prepare('SELECT id,revoked_at FROM growth_share_events WHERE id=? AND user_id=?').bind(shareId, session.userId).first<Row>();
    if (!row) error('SHARE_NOT_FOUND', 404);
    const at = row.revoked_at ? String(row.revoked_at) : nowIso();
    const response = { share: { id: shareId, revokedAt: at } };
    const results = await database().batch([
      leaseGuard(lease, at),
      database().prepare("UPDATE growth_share_events SET revoked_at=COALESCE(revoked_at,?),purge_status='not_required' WHERE id=? AND user_id=?").bind(at, shareId, session.userId),
      shareWriteGuard(session.userId, shareId, at, at),
      audit(session.userId, 'share', shareId, 'share_revoked', at),
      finalize(lease, response, at),
    ]);
    if (Number(results[1]?.meta?.changes || 0) !== 1) error('SHARE_VERSION_CONFLICT', 409);
    return response;
  });
}

// Route-facing aliases retained for the initial additive API paths.
export const getGrowthLibrary = listGrowthLibrary;
export const createWeeklyReview = createGrowthReview;
