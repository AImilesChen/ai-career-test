import { JourneyError, validateJourneyLink } from '@/lib/journey-contract';
import { env } from './env';
import { journeyJson, publicJourneyEnabled, requireJourneyAccess, type JourneyDb } from './journey';
import { getEligibleInterviewCatalogItem, listEligibleInterviewCatalogItems } from './journey-catalog';

type Row = Record<string, unknown>;
type PracticeInput = { catalogItemId: string; catalogItemVersion: number; targetId: string | null; manualRole: string | null };
type VersionInput = { answer: string; reflection: string };

const db = () => env().DB as JourneyDb;
const now = () => new Date().toISOString();
const opaqueId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
const fail = (code: 'RESOURCE_NOT_FOUND' | 'VERSION_CONFLICT' | 'INVALID_LINK' | 'INVALID_LINK_LABEL' | 'IDEMPOTENCY_KEY_REQUIRED' | 'JSON_REQUIRED', status: number): never => { throw new JourneyError(code, status); };
async function hash(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function requireFlag(flag: 'PRIVATE_INTERVIEW_PRACTICE_ENABLED' | 'JOURNEY_TASK_LINKS_ENABLED'): void {
  if (!publicJourneyEnabled(flag)) throw new JourneyError('FEATURE_DISABLED', 404);
}
function requireLinkFlags(): void {
  requireFlag('JOURNEY_TASK_LINKS_ENABLED');
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
}
function idempotencyKey(request: Request): string {
  const key = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(key)) fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  return key;
}
async function rateLimit(userId: string, action: string, limit = 120): Promise<void> {
  const windowStart = Math.floor(Date.now() / 60_000) * 60;
  const row = await db().prepare(`INSERT INTO growth_rate_limits (user_key,action_code,window_start,request_count,updated_at)
    VALUES (?,?,?,1,?) ON CONFLICT(user_key,action_code,window_start) DO UPDATE SET request_count=request_count+1,updated_at=excluded.updated_at
    WHERE request_count<? RETURNING request_count`).bind(userId, action, windowStart, now(), limit).first<Row>();
  if (!row) throw new JourneyError('INVALID_STATE_TRANSITION', 429);
}
function practiceInput(body: Row): PracticeInput {
  const catalogItemId = typeof body.catalogItemId === 'string' ? body.catalogItemId.trim() : '';
  const catalogItemVersion = Number(body.catalogItemVersion);
  const targetId = typeof body.targetId === 'string' && body.targetId.trim() ? body.targetId.trim() : null;
  const manualRole = typeof body.manualRole === 'string' && body.manualRole.trim() ? body.manualRole.trim() : null;
  if (!/^[A-Za-z0-9_:-]{1,160}$/.test(catalogItemId) || !Number.isInteger(catalogItemVersion) || catalogItemVersion < 1
    || (targetId !== null && !/^[A-Za-z0-9_:-]{1,160}$/.test(targetId)) || (manualRole !== null && manualRole.length > 160)
    || (!targetId && !manualRole) || Boolean(targetId && manualRole)) fail('JSON_REQUIRED', 400);
  return { catalogItemId, catalogItemVersion, targetId, manualRole };
}
function versionInput(body: Row): VersionInput {
  const answer = typeof body.answer === 'string' ? body.answer : '';
  const reflection = typeof body.reflection === 'string' ? body.reflection : '';
  if (answer.length > 6000) fail('JSON_REQUIRED', 400);
  if (reflection.length > 1000) fail('JSON_REQUIRED', 400);
  return { answer, reflection };
}
async function replayOrReserve(userId: string, scope: string, key: string, payload: unknown): Promise<Row | null> {
  const scoped = `${userId}:${scope}`;
  const requestHash = await hash(payload);
  const existing = await db().prepare('SELECT request_hash,status,response_json FROM growth_idempotency_keys WHERE scope=? AND key=?').bind(scoped, key).first<Row>();
  if (existing) {
    if (existing.request_hash !== requestHash) throw new JourneyError('VERSION_CONFLICT', 409);
    if (existing.status === 'completed' && existing.response_json) return JSON.parse(String(existing.response_json)) as Row;
    throw new JourneyError('VERSION_CONFLICT', 409);
  }
  await db().prepare("INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at) VALUES (?,?,?,?, 'processing',?,?)")
    .bind(scoped, key, requestHash, key, now(), now()).run();
  return null;
}
async function completeIdempotency(userId: string, scope: string, key: string, response: Row): Promise<void> {
  await db().prepare("UPDATE growth_idempotency_keys SET status='completed',response_json=?,updated_at=? WHERE scope=? AND key=? AND status='processing'")
    .bind(JSON.stringify(response), now(), `${userId}:${scope}`, key).run();
}

export async function listJourneyTargets(request: Request): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_targets');
  const rows = await db().prepare(`SELECT target_id,target_type,career_entry_id,role_title,company_name,version,updated_at
    FROM journey_targets WHERE user_id=? AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>();
  return { targets: rows.results.map((row) => ({ targetId: row.target_id, targetType: row.target_type, careerEntryId: row.career_entry_id || null, roleTitle: row.role_title, companyName: row.company_name || null, version: Number(row.version), updatedAt: row.updated_at })) };
}

export const listPracticeTargets = listJourneyTargets;

export async function listPracticeSetup(request: Request): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_setup');
  const [targets, catalog] = await Promise.all([
    db().prepare(`SELECT target_id,target_type,career_entry_id,role_title,company_name,version,updated_at
      FROM journey_targets WHERE user_id=? AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>(),
    listEligibleInterviewCatalogItems(db()),
  ]);
  return {
    targets: targets.results.map((row) => ({ targetId: row.target_id, targetType: row.target_type, careerEntryId: row.career_entry_id || null, roleTitle: row.role_title, companyName: row.company_name || null, version: Number(row.version), updatedAt: row.updated_at })),
    questions: catalog.filter((row) => row.interview_type !== 'self-check').map((row) => ({ id: row.id, version: Number(row.version), title: row.title, interviewType: row.interview_type })),
  };
}

export async function listInterviewPractices(request: Request): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_list');
  const rows = await db().prepare(`SELECT p.id,p.catalog_item_id,p.catalog_item_version,p.target_id,p.status,p.version,p.created_at,p.updated_at,
      v.answer_text,v.reflection_text,c.title AS question_title,c.interview_type AS question_type,t.role_title AS target_role_title
    FROM private_interview_practices p
    LEFT JOIN private_interview_practice_versions v ON v.practice_id=p.id AND v.version=p.version
    LEFT JOIN interview_catalog_entries c ON c.id=p.catalog_item_id AND c.version=p.catalog_item_version
    LEFT JOIN journey_targets t ON t.target_id=p.target_id AND t.user_id=p.user_id
    WHERE p.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>?
    ORDER BY p.updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>();
  return { practices: rows.results.map(practiceDto) };
}

export async function createInterviewPractice(request: Request): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_create', 20);
  const key = idempotencyKey(request);
  const input = practiceInput(await journeyJson(request));
  const replay = await replayOrReserve(session.userId, 'practice-create', key, input);
  if (replay) return replay;
  const catalog = await getEligibleInterviewCatalogItem(db(), input.catalogItemId, input.catalogItemVersion);
  if (!catalog) throw new JourneyError('RESOURCE_NOT_FOUND', 404);
  if (catalog.interview_type === 'self-check') fail('RESOURCE_NOT_FOUND', 404);
  const questionTitle = catalog.title;
  const questionType = catalog.interview_type;
  const id = opaqueId('practice');
  const at = now();
  const deleteAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
  let targetId = input.targetId;
  if (targetId) {
    const target = await db().prepare(`SELECT target_id FROM journey_targets WHERE target_id=? AND user_id=? AND delete_at>? LIMIT 1`).bind(targetId, session.userId, at).first<Row>();
    if (!target) fail('RESOURCE_NOT_FOUND', 404);
  } else {
    targetId = opaqueId('target');
    await db().prepare(`INSERT INTO journey_targets (target_id,user_id,target_type,career_entry_id,role_title,company_name,jd_text,version,created_at,updated_at,delete_at)
      VALUES (?,?,'career',NULL,?,NULL,NULL,1,?,?,?)`).bind(targetId, session.userId, input.manualRole, at, at, deleteAt).run();
  }
  await db().prepare(`INSERT INTO private_interview_practices
    (id,user_id,catalog_item_id,catalog_item_version,target_id,status,version,created_at,updated_at,delete_at)
    VALUES (?,?,?,?,?,'active',1,?,?,?)`).bind(id, session.userId, input.catalogItemId, input.catalogItemVersion, targetId, at, at, deleteAt).run();
  await db().prepare(`INSERT INTO private_interview_practice_versions
    (id,practice_id,user_id,answer_text,reflection_text,version,created_at) VALUES (?,?,?,'','',1,?)`)
    .bind(opaqueId('practice_version'), id, session.userId, at).run();
  const response = { practice: { id, catalogItemId: input.catalogItemId, catalogItemVersion: input.catalogItemVersion, targetId, questionTitle, questionType, targetRoleTitle: input.manualRole, status: 'active', version: 1, answer: '', reflection: '', createdAt: at, updatedAt: at } };
  await completeIdempotency(session.userId, 'practice-create', key, response);
  return response;
}

function practiceDto(row: Row): Row {
  return { id: row.id, catalogItemId: row.catalog_item_id, catalogItemVersion: Number(row.catalog_item_version), targetId: row.target_id || null, questionTitle: row.question_title || null, questionType: row.question_type || null, targetRoleTitle: row.target_role_title || null,
 status: row.status, version: Number(row.version), answer: row.answer_text || '', reflection: row.reflection_text || '', createdAt: row.created_at, updatedAt: row.updated_at };
}
async function ownedPractice(userId: string, practiceId: string): Promise<Row> {
  const row = await (await db().prepare(`SELECT p.*,v.answer_text,v.reflection_text,c.title AS question_title,c.interview_type AS question_type,t.role_title AS target_role_title FROM private_interview_practices p
    LEFT JOIN private_interview_practice_versions v ON v.practice_id=p.id AND v.version=p.version
    LEFT JOIN interview_catalog_entries c ON c.id=p.catalog_item_id AND c.version=p.catalog_item_version
    LEFT JOIN journey_targets t ON t.target_id=p.target_id AND t.user_id=p.user_id
    WHERE p.id=? AND p.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
    .bind(practiceId, userId, now()).first<Row>());
  if (!row) throw new JourneyError('RESOURCE_NOT_FOUND', 404);
  return row;
}
export async function getInterviewPractice(request: Request, practiceId: string): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_read');
  const practice = await ownedPractice(session.userId, practiceId);
  const versions = await db().prepare('SELECT version,created_at FROM private_interview_practice_versions WHERE practice_id=? AND user_id=? ORDER BY version DESC LIMIT 50').bind(practiceId, session.userId).all<Row>();
  return { practice: practiceDto(practice), versions: versions.results.map((row) => ({ version: Number(row.version), createdAt: row.created_at })) };
}
export async function patchInterviewPractice(request: Request, practiceId: string): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_update', 60);
  const input = versionInput(await journeyJson(request));
  const expected = Number(request.headers.get('if-match'));
  if (!Number.isInteger(expected) || expected < 1) throw new JourneyError('VERSION_CONFLICT', 409);
  await ownedPractice(session.userId, practiceId);
  const at = now();
  const result = await db().prepare(`UPDATE private_interview_practices SET version=version+1,updated_at=?
    WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`)
    .bind(at, practiceId, session.userId, expected, at).run();
  if (Number(result.meta?.changes || 0) !== 1) throw new JourneyError('VERSION_CONFLICT', 409);
  const next = expected + 1;
  await db().prepare(`INSERT INTO private_interview_practice_versions
    (id,practice_id,user_id,answer_text,reflection_text,version,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(opaqueId('practice_version'), practiceId, session.userId, input.answer, input.reflection, next, at).run();
  return { practice: { id: practiceId, version: next, ...input, updatedAt: at } };
}
export async function createInterviewPracticeVersion(request: Request, practiceId: string): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_version', 30);
  const key = idempotencyKey(request);
  const input = versionInput(await journeyJson(request));
  const replay = await replayOrReserve(session.userId, `practice-version:${practiceId}`, key, input);
  if (replay) return replay;
  const current = await ownedPractice(session.userId, practiceId);
  const expected = Number(current.version);
  const at = now();
  const result = await db().prepare(`UPDATE private_interview_practices SET version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted')`)
    .bind(at, practiceId, session.userId, expected).run();
  if (Number(result.meta?.changes || 0) !== 1) throw new JourneyError('VERSION_CONFLICT', 409);
  const next = expected + 1;
  await db().prepare(`INSERT INTO private_interview_practice_versions (id,practice_id,user_id,answer_text,reflection_text,version,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(opaqueId('practice_version'), practiceId, session.userId, input.answer, input.reflection, next, at).run();
  const response = { version: { practiceId, version: next, createdAt: at } };
  await completeIdempotency(session.userId, `practice-version:${practiceId}`, key, response);
  return response;
}
export async function deleteInterviewPractice(request: Request, practiceId: string): Promise<Row> {
  requireFlag('PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const session = await requireJourneyAccess(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  await rateLimit(session.userId, 'practice_delete', 20);
  await journeyJson(request);
  await ownedPractice(session.userId, practiceId);
  const at = now();
  await db().prepare("UPDATE journey_task_links SET deleted_at=? WHERE user_id=? AND source_type='private_interview_practice' AND source_id=? AND deleted_at IS NULL").bind(at, session.userId, practiceId).run();
  await db().prepare("UPDATE private_interview_practices SET status='deletion_requested',delete_at=?,updated_at=? WHERE id=? AND user_id=?").bind(at, at, practiceId, session.userId).run();
  return { deleted: true };
}

export async function listJourneyTaskLinks(request: Request): Promise<Row> {
  requireLinkFlags();
  const session = await requireJourneyAccess(request, 'JOURNEY_TASK_LINKS_ENABLED');
  await rateLimit(session.userId, 'journey_links_read');
  const rows = await db().prepare(`SELECT l.id,l.source_type,l.source_id,l.growth_plan_id,l.growth_action_id,l.label,l.created_at,
      i.title AS action_title,p.catalog_item_id
    FROM journey_task_links l
    JOIN private_interview_practices p ON p.id=l.source_id AND p.user_id=l.user_id AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>?
    JOIN growth_action_plans gp ON gp.id=l.growth_plan_id AND gp.user_id=l.user_id AND gp.status NOT IN ('deletion_requested','deleted')
    JOIN growth_action_items i ON i.id=l.growth_action_id AND i.plan_id=l.growth_plan_id
    WHERE l.user_id=? AND l.source_type='private_interview_practice' AND l.deleted_at IS NULL ORDER BY l.created_at DESC LIMIT 100`)
    .bind(now(), session.userId).all<Row>();
  return { links: rows.results.map((row) => ({ id: row.id, sourceType: row.source_type, sourceId: row.source_id, growthPlanId: row.growth_plan_id, growthActionId: row.growth_action_id, label: row.label, actionTitle: row.action_title, catalogItemId: row.catalog_item_id, createdAt: row.created_at })) };
}
export async function listLinkableGrowthActions(request: Request): Promise<Row> {
  requireLinkFlags();
  const session = await requireJourneyAccess(request, 'JOURNEY_TASK_LINKS_ENABLED');
  await rateLimit(session.userId, 'journey_link_actions');
  const rows = await db().prepare(`SELECT i.id,i.plan_id,i.title,i.status FROM growth_action_items i
    JOIN growth_action_plans p ON p.id=i.plan_id WHERE p.user_id=? AND p.status NOT IN ('deletion_requested','deleted')
    ORDER BY p.updated_at DESC,i.sequence LIMIT 100`).bind(session.userId).all<Row>();
  return { actions: rows.results.map((row) => ({ id: row.id, planId: row.plan_id, title: row.title, status: row.status })) };
}
export async function createJourneyTaskLink(request: Request): Promise<Row> {
  requireLinkFlags();
  const session = await requireJourneyAccess(request, 'JOURNEY_TASK_LINKS_ENABLED');
  await rateLimit(session.userId, 'journey_link_create', 30);
  const key = idempotencyKey(request);
  const input = validateJourneyLink(await journeyJson(request) as unknown as Parameters<typeof validateJourneyLink>[0]);
  const replay = await replayOrReserve(session.userId, 'journey-link-create', key, input);
  if (replay) return replay;
  const source = await db().prepare("SELECT id FROM private_interview_practices WHERE id=? AND user_id=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1").bind(input.sourceId, session.userId, now()).first<Row>();
  if (!source) fail('RESOURCE_NOT_FOUND', 404);
  const action = await db().prepare(`SELECT i.id FROM growth_action_items i JOIN growth_action_plans p ON p.id=i.plan_id
    WHERE i.id=? AND i.plan_id=? AND p.id=? AND p.user_id=? AND p.status NOT IN ('deletion_requested','deleted') LIMIT 1`)
    .bind(input.growthActionId, input.growthPlanId, input.growthPlanId, session.userId).first<Row>();
  if (!action) fail('RESOURCE_NOT_FOUND', 404);
  const existing = await db().prepare(`SELECT id,growth_plan_id,label,created_at,deleted_at FROM journey_task_links WHERE user_id=? AND source_type=? AND source_id=? AND growth_action_id=?`)
    .bind(session.userId, input.sourceType, input.sourceId, input.growthActionId).first<Row>();
  const id = existing?.id ? String(existing.id) : opaqueId('journey_link');
  const at = existing?.created_at ? String(existing.created_at) : now();
  let storedLabel = input.label;
  if (!existing) {
    await db().prepare(`INSERT INTO journey_task_links (id,user_id,source_type,source_id,growth_plan_id,growth_action_id,label,created_at,deleted_at) VALUES (?,?,?,?,?,?,?,?,NULL)`)
      .bind(id, session.userId, input.sourceType, input.sourceId, input.growthPlanId, input.growthActionId, input.label, at).run();
  } else if (existing.deleted_at) {
    await db().prepare(`UPDATE journey_task_links SET growth_plan_id=?,label=?,deleted_at=NULL WHERE id=? AND user_id=? AND deleted_at IS NOT NULL`)
      .bind(input.growthPlanId, input.label, id, session.userId).run();
  } else {
    storedLabel = String(existing.label);
  }
  const response = { link: { id, ...input, label: storedLabel, createdAt: at } };
  await completeIdempotency(session.userId, 'journey-link-create', key, response);
  return response;
}
export async function deleteJourneyTaskLink(request: Request, linkId: string): Promise<Row> {
  requireLinkFlags();
  const session = await requireJourneyAccess(request, 'JOURNEY_TASK_LINKS_ENABLED');
  await rateLimit(session.userId, 'journey_link_delete', 30);
  await journeyJson(request);
  const result = await db().prepare('UPDATE journey_task_links SET deleted_at=? WHERE id=? AND user_id=? AND deleted_at IS NULL').bind(now(), linkId, session.userId).run();
  if (Number(result.meta?.changes || 0) !== 1) fail('RESOURCE_NOT_FOUND', 404);
  return { deleted: true };
}
