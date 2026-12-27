import { JourneyError } from '@/lib/journey-contract';
import { buildPdf } from './resume-pipeline';
import { constantTimeEqual } from './crypto';
import { env } from './env';
import { journeyJson, publicJourneyEnabled, requireJourneyAccess, type JourneyDb } from './journey';
import { getCsrfTokenFromHeader } from './session';

type Row = Record<string, unknown>;
type Evidence = { id: string; factText: string; confirmed: boolean };
export type CoverSection = { id: string; position: number; sectionText: string; evidenceIds: string[]; decision?: string; version?: number };
type CreateInput = { title: string; resumeVersionId: string; targetId: string; evidenceIds: string[]; tone: 'professional' | 'concise' | 'warm'; lengthCode: 'short' | 'standard' };
type R2Object = { body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer> };
type Bucket = { put(key: string, value: ArrayBuffer | Uint8Array, options?: unknown): Promise<unknown>; get(key: string): Promise<R2Object | null>; delete(key: string): Promise<void> };

const db = () => env().DB as JourneyDb;
const now = () => new Date().toISOString();
const makeId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
const RESOURCE_ID = /^[A-Za-z][A-Za-z0-9_-]{7,179}$/;
const DAY = 86_400_000;

function fail(code: 'RESOURCE_NOT_FOUND' | 'VERSION_CONFLICT' | 'INVALID_STATE_TRANSITION' | 'IDEMPOTENCY_KEY_REQUIRED' | 'JSON_REQUIRED', status: number, message?: string): never {
  throw new JourneyError(code, status, message);
}
function requireFlag(): void {
  if (!publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')) throw new JourneyError('FEATURE_DISABLED', 404);
}
function bucket(): Bucket {
  const value = env().RESUME_BUCKET as Bucket | undefined;
  if (!value) fail('INVALID_STATE_TRANSITION', 503);
  return value;
}
function strictObject(value: unknown, allowed: readonly string[], required: readonly string[] = []): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('JSON_REQUIRED', 422);
  const body = value as Row;
  if (Object.keys(body).some((name) => !allowed.includes(name)) || required.some((name) => !Object.prototype.hasOwnProperty.call(body, name))) fail('JSON_REQUIRED', 422);
  return body;
}
function requiredText(value: unknown, max: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > max) fail('JSON_REQUIRED', 422);
  return text;
}
function resourceId(value: unknown): string {
  const text = requiredText(value, 180);
  if (!RESOURCE_ID.test(text)) fail('JSON_REQUIRED', 422);
  return text;
}
function parseArray(value: unknown): unknown[] {
  try { const parsed = JSON.parse(String(value || '[]')); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
function formatEtag(version: number): string {
  if (!Number.isSafeInteger(version) || version < 1) fail('VERSION_CONFLICT', 409);
  return `"${version}"`;
}
function parseEtag(value: string | null): number {
  const match = /^(?:W\/)?"([1-9]\d*)"$/.exec(value || '');
  const version = match ? Number(match[1]) : Number.NaN;
  if (!Number.isSafeInteger(version)) fail('VERSION_CONFLICT', 409);
  return version;
}
function requestKey(request: Request): string {
  const value = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(value)) fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  return value;
}
function assertCsrf(request: Request, sessionToken: string): void {
  const cookie = getCsrfTokenFromHeader(request) || '';
  const header = request.headers.get('x-csrf-token') || '';
  if (!sessionToken || !cookie || !header || !constantTimeEqual(sessionToken, cookie) || !constantTimeEqual(sessionToken, header)) throw new JourneyError('CSRF_REJECTED', 403);
}
async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
async function rateLimit(userId: string, action: string, limit = 60): Promise<void> {
  const windowStart = Math.floor(Date.now() / 60_000) * 60;
  const row = await db().prepare(`INSERT INTO growth_rate_limits (user_key,action_code,window_start,request_count,updated_at)
    VALUES (?,?,?,1,?) ON CONFLICT(user_key,action_code,window_start) DO UPDATE SET request_count=request_count+1,updated_at=excluded.updated_at
    WHERE request_count<? RETURNING request_count`).bind(userId, action, windowStart, now(), limit).first<Row>();
  if (!row) throw new JourneyError('INVALID_STATE_TRANSITION', 429);
}

export function validateCreateCoverLetterInput(value: unknown): CreateInput {
  const body = strictObject(value, ['title', 'resumeVersionId', 'targetId', 'evidenceIds', 'tone', 'lengthCode'], ['title', 'resumeVersionId', 'targetId', 'evidenceIds', 'tone', 'lengthCode']);
  if (!Array.isArray(body.evidenceIds) || body.evidenceIds.some((item) => typeof item !== 'string')) fail('JSON_REQUIRED', 422);
  const evidenceIds = (body.evidenceIds as string[]).map(resourceId);
  if (evidenceIds.length < 2 || evidenceIds.length > 3 || new Set(evidenceIds).size !== evidenceIds.length) fail('JSON_REQUIRED', 422);
  const tone = body.tone;
  const lengthCode = body.lengthCode;
  if (!['professional', 'concise', 'warm'].includes(String(tone)) || !['short', 'standard'].includes(String(lengthCode))) fail('JSON_REQUIRED', 422);
  return { title: requiredText(body.title, 160), resumeVersionId: resourceId(body.resumeVersionId), targetId: resourceId(body.targetId), evidenceIds, tone: tone as CreateInput['tone'], lengthCode: lengthCode as CreateInput['lengthCode'] };
}

function sectionId(position: number): string {
  return `cover_section_${position}_${crypto.randomUUID().replaceAll('-', '')}`;
}
export function buildDeterministicCoverLetter(input: { roleTitle: string; companyName?: string | null; jdText: string; tone: CreateInput['tone']; lengthCode: CreateInput['lengthCode']; evidence: Evidence[] }): CoverSection[] {
  if (!input.jdText.trim() || input.evidence.length < 2 || input.evidence.length > 3 || input.evidence.some((item) => !item.confirmed || !item.factText.trim())) fail('INVALID_STATE_TRANSITION', 422);
  const company = input.companyName?.trim() || 'your organization';
  const role = input.roleTitle.trim();
  const opening = input.tone === 'warm' ? `I am excited to apply for the ${role} role at ${company}.` : input.tone === 'concise' ? `I am applying for the ${role} role at ${company}.` : `I am writing to apply for the ${role} role at ${company}.`;
  const sections: CoverSection[] = [{ id: sectionId(0), position: 0, sectionText: `${opening} ${input.evidence[0].factText}`, evidenceIds: [input.evidence[0].id] }];
  const remaining = input.lengthCode === 'short' ? input.evidence.slice(1, 2) : input.evidence.slice(1);
  remaining.forEach((item, index) => sections.push({ id: sectionId(index + 1), position: index + 1, sectionText: `${item.factText} This confirmed experience is relevant to the responsibilities described in the job description.`, evidenceIds: [item.id] }));
  const last = input.evidence[input.evidence.length - 1];
  sections.push({ id: sectionId(sections.length), position: sections.length, sectionText: `${last.factText} I would welcome the opportunity to discuss how this confirmed experience could support the ${role} role.`, evidenceIds: [last.id] });
  return sections;
}

const UNVERIFIED_ASSERTION = /\b(?:achieved|built|certified|created|delivered|developed|earned|employed|expert|experienced|founded|graduated|increased|launched|led|managed|owned|proficient|reduced|served|studied|worked)\b/i;

export function validateCoverLetterSectionsForVersion(sections: CoverSection[], evidence: Evidence[], jdText: string): void {
  if (!sections.length || sections.length > 12 || !jdText.trim()) fail('INVALID_STATE_TRANSITION', 422);
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const allowedNumbers = new Set([...evidence.map((item) => item.factText), jdText].join(' ').match(/\b\d+(?:[.,]\d+)*(?:%|x)?\b/gi) || []);
  const positions = new Set<number>();
  for (const section of sections) {
    if (section.decision !== 'accepted' || !section.sectionText.trim() || section.sectionText.length > 6000 || !section.evidenceIds.length || section.evidenceIds.length > 3 || positions.has(section.position)) fail('INVALID_STATE_TRANSITION', 422);
    positions.add(section.position);
    const lineage = section.evidenceIds.map((evidenceId) => byId.get(evidenceId));
    if (lineage.some((item) => !item || !item.confirmed)) fail('INVALID_STATE_TRANSITION', 422);
    if (!lineage.some((item) => section.sectionText.includes(item!.factText))) fail('INVALID_STATE_TRANSITION', 422, 'Each accepted paragraph must retain an exact confirmed fact.');
    const residual = lineage.reduce((text, item) => text.replaceAll(item!.factText, ' '), section.sectionText);
    if (UNVERIFIED_ASSERTION.test(residual)) fail('INVALID_STATE_TRANSITION', 422, 'Unverified factual assertion outside confirmed evidence.');
    const numbers = section.sectionText.match(/\b\d+(?:[.,]\d+)*(?:%|x)?\b/gi) || [];
    if (numbers.some((value) => !allowedNumbers.has(value))) fail('INVALID_STATE_TRANSITION', 422, 'Unverified numeric claim.');
  }
}

async function ownedProject(userId: string, projectId: string): Promise<Row> {
  const row = await db().prepare(`SELECT * FROM cover_letter_projects WHERE id=? AND user_id=?
    AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1`).bind(projectId, userId, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  return row;
}
async function resumeVersionEvidence(userId: string, versionId: string): Promise<{ row: Row; evidence: Evidence[] }> {
  const row = await db().prepare(`SELECT v.*,p.title AS resume_title FROM resume_versions_v2 v JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
    WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`).bind(versionId, userId, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  const document = JSON.parse(String(row.document_json || '{}')) as Row;
  const source = Array.isArray(document.evidence) ? document.evidence as Row[] : [];
  const evidence = source.map((item) => ({ id: String(item.id || ''), factText: String(item.factText || ''), confirmed: Boolean(item.confirmed) })).filter((item) => RESOURCE_ID.test(item.id) && item.factText);
  return { row, evidence };
}
async function ownedTarget(userId: string, targetId: string): Promise<Row> {
  const row = await db().prepare(`SELECT target_id,role_title,company_name,jd_text,version FROM journey_targets
    WHERE target_id=? AND user_id=? AND target_type='job' AND delete_at>? LIMIT 1`).bind(targetId, userId, now()).first<Row>();
  if (!row || !String(row.jd_text || '').trim()) fail('RESOURCE_NOT_FOUND', 404);
  return row;
}
function selectedEvidence(all: Evidence[], ids: string[]): Evidence[] {
  const byId = new Map(all.map((item) => [item.id, item]));
  const selected = ids.map((item) => byId.get(item));
  if (selected.some((item) => !item || !item.confirmed)) fail('INVALID_STATE_TRANSITION', 422);
  return selected as Evidence[];
}

type Claim = { replay: Row | null; hash: string };
async function claim(userId: string, key: string, operation: string, payload: unknown): Promise<Claim> {
  const hash = await digest(JSON.stringify({ operation, payload }));
  const at = now();
  await db().prepare(`DELETE FROM cover_letter_idempotency WHERE
    (status='pending' AND updated_at<=?) OR (status='completed' AND updated_at<=?)`)
    .bind(new Date(Date.now() - 15 * 60_000).toISOString(), new Date(Date.now() - DAY).toISOString()).run();
  const inserted = await db().prepare(`INSERT OR IGNORE INTO cover_letter_idempotency
    (user_id,idempotency_key,operation,request_hash,status,response_json,created_at,updated_at) VALUES (?,?,?,?,'pending',NULL,?,?)`).bind(userId, key, operation, hash, at, at).run();
  if (Number(inserted.meta?.changes || 0) === 1) return { replay: null, hash };
  const existing = await db().prepare('SELECT operation,request_hash,status,response_json FROM cover_letter_idempotency WHERE user_id=? AND idempotency_key=? LIMIT 1').bind(userId, key).first<Row>();
  if (!existing || existing.operation !== operation || existing.request_hash !== hash) fail('VERSION_CONFLICT', 409);
  if (existing.status === 'completed' && existing.response_json) return { replay: JSON.parse(String(existing.response_json)) as Row, hash };
  fail('VERSION_CONFLICT', 409);
}
function completeStatement(userId: string, key: string, hash: string, response: Row, at = now()) {
  return db().prepare(`UPDATE cover_letter_idempotency SET status='completed',response_json=?,updated_at=?
    WHERE user_id=? AND idempotency_key=? AND request_hash=? AND status='pending'`).bind(JSON.stringify(response), at, userId, key, hash);
}
function completeFencedStatement(userId: string, key: string, hash: string, response: Row, projectId: string, token: string, at = now()) {
  return db().prepare(`UPDATE cover_letter_idempotency SET status='completed',response_json=?,updated_at=?
    WHERE user_id=? AND idempotency_key=? AND request_hash=? AND status='pending'
      AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(JSON.stringify(response), at, userId, key, hash, projectId, userId, token);
}
async function release(userId: string, key: string, hash: string): Promise<void> {
  await db().prepare("DELETE FROM cover_letter_idempotency WHERE user_id=? AND idempotency_key=? AND request_hash=? AND status='pending'").bind(userId, key, hash).run();
}
async function batch(statements: ReturnType<JourneyDb['prepare']>[]): Promise<void> {
  const database = db();
  if (!database.batch) throw new JourneyError('INVALID_STATE_TRANSITION', 503, 'Atomic D1 batch support is required.');
  await database.batch(statements);
}
async function withClaim<T>(userId: string, key: string, hash: string, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (error) { await release(userId, key, hash).catch(() => undefined); throw error; }
}
function projectDto(row: Row): Row {
  return { id: row.id, resumeVersionId: row.resume_version_id, targetId: row.target_id, title: row.title, tone: row.tone, lengthCode: row.length_code, status: row.status, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at };
}
export function coverLetterProjectListDto(row: Row): Row {
  return {
    ...projectDto(row),
    resumeTitle: row.resume_title || null,
    resumeVersion: row.resume_version == null ? null : Number(row.resume_version),
    roleTitle: row.role_title || null,
    companyName: row.company_name || null,
  };
}
function sectionDto(row: Row): CoverSection {
  return { id: String(row.id), position: Number(row.position), sectionText: String(row.section_text), evidenceIds: parseArray(row.evidence_ids_json).filter((value): value is string => typeof value === 'string'), decision: String(row.decision), version: Number(row.version) };
}

export async function listCoverLetterProjects(request: Request): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  await rateLimit(session.userId, 'cover_letter_list', 120);
  if (new URL(request.url).searchParams.get('include') === 'options') {
    const [versions, targets] = await Promise.all([
      db().prepare(`SELECT v.id,v.version,v.document_json,v.created_at,p.title FROM resume_versions_v2 v JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
        WHERE v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? ORDER BY v.created_at DESC LIMIT 50`).bind(session.userId, now()).all<Row>(),
      db().prepare(`SELECT target_id,role_title,company_name,version FROM journey_targets WHERE user_id=? AND target_type='job'
        AND jd_text IS NOT NULL AND length(trim(jd_text))>0 AND delete_at>? ORDER BY updated_at DESC LIMIT 50`).bind(session.userId, now()).all<Row>(),
    ]);
    return { resumeVersions: versions.results.map((row) => { const document = JSON.parse(String(row.document_json || '{}')) as Row; const evidence = Array.isArray(document.evidence) ? (document.evidence as Row[]).filter((item) => Boolean(item.confirmed)).map((item) => ({ id: item.id, factText: item.factText, evidenceType: item.evidenceType })) : []; return { id: row.id, title: row.title, version: Number(row.version), createdAt: row.created_at, evidence }; }), targets: targets.results.map((row) => ({ targetId: row.target_id, roleTitle: row.role_title, companyName: row.company_name, version: Number(row.version) })) };
  }
  const timestamp = now();
  const rows = await db().prepare(`SELECT p.*,CASE WHEN r.id IS NULL THEN NULL ELSE v.version END AS resume_version,r.title AS resume_title,t.role_title,t.company_name
    FROM cover_letter_projects p
    LEFT JOIN resume_versions_v2 v ON v.id=p.resume_version_id AND v.user_id=p.user_id
    LEFT JOIN resume_projects_v2 r ON r.id=v.project_id AND r.user_id=p.user_id AND r.status NOT IN ('deletion_requested','deleted') AND r.delete_at>?
    LEFT JOIN journey_targets t ON t.target_id=p.target_id AND t.user_id=p.user_id AND t.target_type='job' AND t.delete_at>?
    WHERE p.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>?
    ORDER BY p.updated_at DESC LIMIT 100`).bind(timestamp, timestamp, session.userId, timestamp).all<Row>();
  return { projects: rows.results.map(coverLetterProjectListDto) };
}

export async function createCoverLetterProject(request: Request): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const input = validateCreateCoverLetterInput(await journeyJson(request));
  const replay = await claim(session.userId, key, 'project-create', input);
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    await rateLimit(session.userId, 'cover_letter_create', 20);
    const version = await resumeVersionEvidence(session.userId, input.resumeVersionId);
    selectedEvidence(version.evidence, input.evidenceIds);
    await ownedTarget(session.userId, input.targetId);
    const projectId = makeId('cover_project');
    const at = now();
    const response = { id: projectId, project: { id: projectId, ...input, status: 'draft', version: 1, createdAt: at, updatedAt: at } };
    await batch([
      db().prepare(`INSERT INTO cover_letter_projects
        (id,user_id,resume_version_id,target_id,title,tone,length_code,status,version,created_at,updated_at,delete_at,selected_evidence_ids_json,draft_write_token)
        VALUES (?,?,?,?,?,?,?,'draft',1,?,?,?,?,NULL)`).bind(projectId, session.userId, input.resumeVersionId, input.targetId, input.title, input.tone, input.lengthCode, at, at, new Date(Date.now() + 30 * DAY).toISOString(), JSON.stringify(input.evidenceIds)),
      completeStatement(session.userId, key, replay.hash, response, at),
    ]);
    return response;
  });
}

export async function getCoverLetterProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  await rateLimit(session.userId, 'cover_letter_read', 120);
  const project = await ownedProject(session.userId, projectId);
  const [sections, suggestions, versions, exports, resume, target] = await Promise.all([
    db().prepare('SELECT * FROM cover_letter_sections WHERE project_id=? AND user_id=? ORDER BY position,id').bind(projectId, session.userId).all<Row>(),
    db().prepare('SELECT * FROM cover_letter_suggestions WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>(),
    db().prepare('SELECT id,version,created_at FROM cover_letter_versions WHERE project_id=? AND user_id=? ORDER BY version DESC LIMIT 50').bind(projectId, session.userId).all<Row>(),
    db().prepare(`SELECT id,version_id,status,object_delete_at,created_at FROM cover_letter_exports WHERE project_id=? AND user_id=? AND revoked_at IS NULL AND object_delete_at>? ORDER BY created_at DESC LIMIT 50`).bind(projectId, session.userId, now()).all<Row>(),
    resumeVersionEvidence(session.userId, String(project.resume_version_id)),
    ownedTarget(session.userId, String(project.target_id)),
  ]);
  const selectedIds = parseArray(project.selected_evidence_ids_json).filter((value): value is string => typeof value === 'string');
  const evidence = selectedEvidence(resume.evidence, selectedIds);
  return { $etag: formatEtag(Number(project.version)), project: projectDto(project), target: { id: target.target_id, roleTitle: target.role_title, companyName: target.company_name, version: Number(target.version) }, evidence, sections: sections.results.map(sectionDto), suggestions: suggestions.results.map((row) => ({ id: row.id, sectionId: row.section_id, suggestionText: row.suggestion_text, evidenceIds: parseArray(row.evidence_ids_json), decision: row.decision, version: Number(row.version), etag: formatEtag(Number(row.version)) })), versions: versions.results.map((row) => ({ id: row.id, version: Number(row.version), createdAt: row.created_at })), exports: exports.results.map((row) => ({ id: row.id, versionId: row.version_id, status: row.status, objectDeleteAt: row.object_delete_at, createdAt: row.created_at })) };
}

export async function patchCoverLetterProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request), ['title', 'tone', 'lengthCode']);
  if (!Object.keys(body).length) fail('JSON_REQUIRED', 422);
  const expected = parseEtag(request.headers.get('if-match'));
  const replay = await claim(session.userId, key, `project-patch:${projectId}`, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    const project = await ownedProject(session.userId, projectId);
    if (Number(project.version) !== expected) fail('VERSION_CONFLICT', 409);
    const title = body.title === undefined ? String(project.title) : requiredText(body.title, 160);
    const tone = body.tone === undefined ? String(project.tone) : String(body.tone);
    const lengthCode = body.lengthCode === undefined ? String(project.length_code) : String(body.lengthCode);
    if (!['professional', 'concise', 'warm'].includes(tone) || !['short', 'standard'].includes(lengthCode)) fail('JSON_REQUIRED', 422);
    const at = now(); const token = makeId('cover_write');
    const response = { id: projectId, $etag: formatEtag(expected + 1), project: { id: projectId, title, tone, lengthCode, version: expected + 1, updatedAt: at } };
    await batch([
      db().prepare(`UPDATE cover_letter_projects SET title=?,tone=?,length_code=?,version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(title, tone, lengthCode, at, token, projectId, session.userId, expected, at),
      completeFencedStatement(session.userId, key, replay.hash, response, projectId, token, at),
    ]);
    const committed = await db().prepare('SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?').bind(projectId, session.userId, token).first<Row>();
    if (!committed) fail('VERSION_CONFLICT', 409);
    return response;
  });
}

function validateSavedSections(value: unknown, selectedIds: string[]): CoverSection[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) fail('JSON_REQUIRED', 422);
  const allowed = new Set(selectedIds);
  const rows = value.map((raw, position) => {
    const item = strictObject(raw, ['id', 'position', 'sectionText', 'evidenceIds'], ['id', 'position', 'sectionText', 'evidenceIds']);
    if (!Array.isArray(item.evidenceIds) || item.evidenceIds.some((id) => typeof id !== 'string')) fail('JSON_REQUIRED', 422);
    const evidenceIds = item.evidenceIds as string[];
    if (!evidenceIds.length || evidenceIds.length > 3 || evidenceIds.some((id) => !allowed.has(id)) || new Set(evidenceIds).size !== evidenceIds.length || !Number.isInteger(item.position) || Number(item.position) !== position) fail('JSON_REQUIRED', 422);
    return { id: resourceId(item.id), position, sectionText: requiredText(item.sectionText, 6000), evidenceIds };
  });
  if (new Set(rows.map((item) => item.id)).size !== rows.length) fail('JSON_REQUIRED', 422);
  return rows;
}

export async function saveCoverLetterDraft(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request, 256_000), ['action', 'sections'], ['action']);
  const action = String(body.action);
  if (!['generate', 'save'].includes(action) || (action === 'generate' && body.sections !== undefined) || (action === 'save' && body.sections === undefined)) fail('JSON_REQUIRED', 422);
  const expected = parseEtag(request.headers.get('if-match'));
  const replay = await claim(session.userId, key, `draft:${projectId}`, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    await rateLimit(session.userId, 'cover_letter_draft', 30);
    const project = await ownedProject(session.userId, projectId);
    if (Number(project.version) !== expected) fail('VERSION_CONFLICT', 409);
    const version = await resumeVersionEvidence(session.userId, String(project.resume_version_id));
    const ids = parseArray(project.selected_evidence_ids_json).filter((value): value is string => typeof value === 'string');
    const evidence = selectedEvidence(version.evidence, ids);
    const target = await ownedTarget(session.userId, String(project.target_id));
    const sections = action === 'generate' ? buildDeterministicCoverLetter({ roleTitle: String(target.role_title), companyName: target.company_name ? String(target.company_name) : null, jdText: String(target.jd_text), tone: project.tone as CreateInput['tone'], lengthCode: project.length_code as CreateInput['lengthCode'], evidence }) : validateSavedSections(body.sections, ids);
    const at = now(); const token = makeId('cover_draft');
    const response = { id: projectId, $etag: formatEtag(expected + 1), projectId, version: expected + 1, sectionCount: sections.length, generated: action === 'generate', updatedAt: at };
    const statements: ReturnType<JourneyDb['prepare']>[] = [
      db().prepare(`UPDATE cover_letter_projects SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, token, projectId, session.userId, expected, at),
      db().prepare(`DELETE FROM cover_letter_suggestions WHERE project_id=? AND user_id=? AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, token),
      db().prepare(`DELETE FROM cover_letter_sections WHERE project_id=? AND user_id=? AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, token),
    ];
    for (const section of sections) {
      const suggestionId = makeId('cover_suggestion');
      statements.push(db().prepare(`INSERT INTO cover_letter_sections (id,project_id,user_id,position,section_text,evidence_ids_json,decision,version,created_at,updated_at)
        SELECT ?,?,?,?,?,?,'pending',1,?,? WHERE EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(section.id, projectId, session.userId, section.position, section.sectionText, JSON.stringify(section.evidenceIds), at, at, projectId, session.userId, token));
      statements.push(db().prepare(`INSERT INTO cover_letter_suggestions (id,project_id,user_id,section_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at)
        SELECT ?,?,?,?,?,?,'pending',1,?,? WHERE EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(suggestionId, projectId, session.userId, section.id, section.sectionText, JSON.stringify(section.evidenceIds), at, at, projectId, session.userId, token));
    }
    if (action === 'generate') statements.push(db().prepare(`INSERT INTO journey_usage_ledger (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
      SELECT ?,?,'cover_letter_builder','draft',?,?,?,1,'completed',? WHERE EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(makeId('journey_usage'), session.userId, projectId, key, replay.hash, at, projectId, session.userId, token));
    statements.push(completeFencedStatement(session.userId, key, replay.hash, response, projectId, token, at));
    await batch(statements);
    const committed = await db().prepare('SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?').bind(projectId, session.userId, token).first<Row>();
    if (!committed) fail('VERSION_CONFLICT', 409);
    return response;
  });
}

export async function patchCoverLetterSuggestion(request: Request, suggestionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request), ['decision'], ['decision']);
  const decision = String(body.decision);
  if (!['accepted', 'rejected'].includes(decision)) fail('JSON_REQUIRED', 422);
  const expected = parseEtag(request.headers.get('if-match'));
  const replay = await claim(session.userId, key, `suggestion:${suggestionId}`, { expected, decision });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    const suggestion = await db().prepare('SELECT * FROM cover_letter_suggestions WHERE id=? AND user_id=? LIMIT 1').bind(suggestionId, session.userId).first<Row>();
    if (!suggestion) fail('RESOURCE_NOT_FOUND', 404);
    const project = await ownedProject(session.userId, String(suggestion.project_id));
    if (Number(suggestion.version) !== expected) fail('VERSION_CONFLICT', 409);
    const at = now(); const token = makeId('cover_decision');
    const response = { id: suggestionId, $etag: formatEtag(Number(project.version) + 1), projectId: suggestion.project_id, projectVersion: Number(project.version) + 1, suggestion: { id: suggestionId, decision, version: expected + 1, etag: formatEtag(expected + 1) } };
    await batch([
      db().prepare(`UPDATE cover_letter_projects SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, token, suggestion.project_id, session.userId, Number(project.version), at),
      db().prepare(`UPDATE cover_letter_suggestions SET decision=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?
        AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(decision, at, suggestionId, session.userId, expected, suggestion.project_id, session.userId, token),
      db().prepare(`UPDATE cover_letter_sections SET decision=?,version=version+1,updated_at=? WHERE id=? AND project_id=? AND user_id=?
        AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(decision, at, suggestion.section_id, suggestion.project_id, session.userId, suggestion.project_id, session.userId, token),
      completeFencedStatement(session.userId, key, replay.hash, response, String(suggestion.project_id), token, at),
    ]);
    const committed = await db().prepare('SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?').bind(suggestion.project_id, session.userId, token).first<Row>();
    if (!committed) fail('VERSION_CONFLICT', 409);
    return response;
  });
}

export async function createCoverLetterVersion(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request), []);
  const expected = parseEtag(request.headers.get('if-match'));
  const replay = await claim(session.userId, key, `version:${projectId}`, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    const project = await ownedProject(session.userId, projectId);
    if (Number(project.version) !== expected) fail('VERSION_CONFLICT', 409);
    const rows = await db().prepare('SELECT * FROM cover_letter_sections WHERE project_id=? AND user_id=? ORDER BY position,id').bind(projectId, session.userId).all<Row>();
    const suggestions = await db().prepare('SELECT decision FROM cover_letter_suggestions WHERE project_id=? AND user_id=?').bind(projectId, session.userId).all<Row>();
    if (!suggestions.results.length || suggestions.results.some((item) => item.decision === 'pending')) fail('INVALID_STATE_TRANSITION', 409);
    const accepted = rows.results.map(sectionDto).filter((item) => item.decision === 'accepted');
    const version = await resumeVersionEvidence(session.userId, String(project.resume_version_id));
    const ids = parseArray(project.selected_evidence_ids_json).filter((value): value is string => typeof value === 'string');
    const evidence = selectedEvidence(version.evidence, ids);
    const target = await ownedTarget(session.userId, String(project.target_id));
    validateCoverLetterSectionsForVersion(accepted, evidence, String(target.jd_text));
    const prior = await db().prepare('SELECT MAX(version) AS version FROM cover_letter_versions WHERE project_id=? AND user_id=?').bind(projectId, session.userId).first<Row>();
    const number = Number(prior?.version || 0) + 1;
    const versionId = makeId('cover_version');
    const at = now(); const token = makeId('cover_snapshot');
    const document = { projectId, title: project.title, tone: project.tone, lengthCode: project.length_code, resumeVersionId: project.resume_version_id, target: { id: target.target_id, roleTitle: target.role_title, companyName: target.company_name, version: Number(target.version) }, evidence, sections: accepted };
    const response = { id: versionId, $etag: formatEtag(expected + 1), projectId, projectVersion: expected + 1, version: { id: versionId, projectId, version: number, createdAt: at }, lineage: { resumeVersionId: project.resume_version_id, evidenceIds: ids, sectionIds: accepted.map((item) => item.id) } };
    await batch([
      db().prepare(`UPDATE cover_letter_projects SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, token, projectId, session.userId, expected, at),
      db().prepare(`INSERT INTO cover_letter_versions (id,project_id,user_id,document_json,version,created_at)
        SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(versionId, projectId, session.userId, JSON.stringify(document), number, at, projectId, session.userId, token),
      completeFencedStatement(session.userId, key, replay.hash, response, projectId, token, at),
    ]);
    const committed = await db().prepare('SELECT id FROM cover_letter_versions WHERE id=? AND user_id=?').bind(versionId, session.userId).first<Row>();
    if (!committed) fail('VERSION_CONFLICT', 409);
    return response;
  });
}

export async function deleteCoverLetterProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request), []);
  const replay = await claim(session.userId, key, `delete:${projectId}`, body);
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    const project = await ownedProject(session.userId, projectId);
    const at = now(); const token = makeId('cover_delete'); const response = { id: projectId, deleted: true };
    await batch([
      db().prepare("UPDATE cover_letter_projects SET status='deletion_requested',delete_at=?,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted')").bind(at, at, token, projectId, session.userId, Number(project.version)),
      db().prepare(`UPDATE cover_letter_exports SET status='revoked',revoked_at=?,updated_at=? WHERE project_id=? AND user_id=? AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(at, at, projectId, session.userId, projectId, session.userId, token),
      completeFencedStatement(session.userId, key, replay.hash, response, projectId, token, at),
    ]);
    const committed = await db().prepare('SELECT 1 FROM cover_letter_projects WHERE id=? AND user_id=? AND draft_write_token=?').bind(projectId, session.userId, token).first<Row>();
    if (!committed) fail('VERSION_CONFLICT', 409);
    return response;
  });
}

function documentText(document: Row): string {
  const sections = Array.isArray(document.sections) ? document.sections as Row[] : [];
  return sections.map((section) => String(section.sectionText || '')).filter(Boolean).join('\n\n');
}
export async function createCoverLetterExport(request: Request, versionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request);
  const body = strictObject(await journeyJson(request), ['template']);
  const template = String(body.template || 'classic');
  if (!['modern', 'classic', 'minimal'].includes(template)) fail('JSON_REQUIRED', 422);
  const replay = await claim(session.userId, key, `export:${versionId}`, { template });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, key, replay.hash, async () => {
    const version = await db().prepare(`SELECT v.*,p.title,p.status AS project_status,p.delete_at FROM cover_letter_versions v JOIN cover_letter_projects p ON p.id=v.project_id AND p.user_id=v.user_id
      WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`).bind(versionId, session.userId, now()).first<Row>();
    if (!version) fail('RESOURCE_NOT_FOUND', 404);
    const document = JSON.parse(String(version.document_json || '{}')) as Row;
    const bytes = await buildPdf(documentText(document), template as 'modern' | 'classic' | 'minimal');
    const exportId = makeId('cover_export');
    const token = `${makeId('download')}.${crypto.randomUUID().replaceAll('-', '')}`;
    const tokenHash = await digest(token);
    const at = now(); const expires = new Date(Date.now() + 15 * 60_000).toISOString(); const deleteAt = new Date(Date.now() + 7 * DAY).toISOString();
    const objectKey = `journey-r2/cover-letter/${session.userId}/${exportId}.pdf`;
    try {
      await bucket().put(objectKey, bytes, { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { module: 'cover_letter_builder', versionId } });
      const response = { id: exportId, export: { id: exportId, projectId: version.project_id, versionId, status: 'ready', objectDeleteAt: deleteAt, downloadExpiresAt: expires, downloadUrl: `/v1/cover-letter-exports/${exportId}/download?token=${encodeURIComponent(token)}` }, lineage: { projectId: version.project_id, versionId, exportId } };
      await batch([
        db().prepare(`INSERT INTO cover_letter_exports (id,project_id,version_id,user_id,r2_key,status,download_token_hash,download_expires_at,object_delete_at,revoked_at,created_at,updated_at)
          VALUES (?,?,?,?,?,'ready',?,?,?,NULL,?,?)`).bind(exportId, version.project_id, versionId, session.userId, objectKey, tokenHash, expires, deleteAt, at, at),
        completeStatement(session.userId, key, replay.hash, response, at),
      ]);
      return response;
    } catch (error) {
      await bucket().delete(objectKey).catch(() => undefined);
      throw error;
    }
  });
}

export async function downloadCoverLetterExport(request: Request, exportId: string): Promise<Response> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED');
  await rateLimit(session.userId, 'cover_letter_download', 60);
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!token) fail('RESOURCE_NOT_FOUND', 404);
  const tokenHash = await digest(token);
  const row = await db().prepare(`SELECT e.*,p.status AS project_status,p.delete_at FROM cover_letter_exports e JOIN cover_letter_projects p ON p.id=e.project_id AND p.user_id=e.user_id
    WHERE e.id=? AND e.user_id=? AND e.download_token_hash=? AND e.status='ready' AND e.revoked_at IS NULL AND e.download_expires_at>? AND e.object_delete_at>?
      AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`).bind(exportId, session.userId, tokenHash, now(), now(), now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  const object = await bucket().get(String(row.r2_key));
  if (!object) fail('RESOURCE_NOT_FOUND', 404);
  return new Response(object.body, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="cover-letter.pdf"', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}

// Called only after the builder route verifies the session, CSRF and Pro/legacy access.
// Create a separate, explicitly approved evidence snapshot. Never copy a complete CV.
export async function letterFromBuilder(user:string,key:string,data:Row){
  requireFlag()
  const role=requiredText(data.role,100),company=data.company?requiredText(data.company,100):null
  const posting=requiredText(data.job,12000)
  if(!Array.isArray(data.facts)||data.facts.length<2||data.facts.length>3)fail('JSON_REQUIRED',422)
  const facts=data.facts.map(v=>requiredText(v,1500))
  if(new Set(facts).size!==facts.length||facts.some(v=>/[\r\n]/.test(v)))fail('JSON_REQUIRED',422)
  const replay=await claim(user,key,'builder-letter',{role,company,posting,facts})
  if(replay.replay)return replay.replay
  return withClaim(user,key,replay.hash,async()=>{
    await rateLimit(user,'cover_letter_create',20)
    const target=makeId('target'),project=makeId('resume_project'),version=makeId('resume_version'),letter=makeId('cover_project')
    const at=now(),expiry=new Date(Date.now()+30*DAY).toISOString()
    const title=role+' · Cover letter facts'
    const evidence=facts.map(factText=>({id:makeId('resume_evidence'),factText,confirmed:true,evidenceType:'experience',sourceType:'manual',userAsserted:true,version:1}))
    const ids=evidence.map(e=>e.id), refs=JSON.stringify(ids)
    const section={id:makeId('resume_section'),sectionType:'experience',evidenceIds:ids,position:0,version:1}
    const document={projectId:project,title,evidence,sections:[section],acceptedSuggestions:[]}
    const response={id:letter}
    const q=(sql:string,...args:unknown[])=>db().prepare(sql).bind(...args)
    await batch([
      q(`INSERT INTO journey_targets(target_id,user_id,target_type,role_title,company_name,jd_text,created_at,updated_at,delete_at)
        VALUES(?,?,'job',?,?,?,?,?,?)`,target,user,role,company,posting,at,at,expiry),
      q(`INSERT INTO resume_projects_v2(id,user_id,target_job_id,title,selected_template,status,created_at,updated_at,delete_at)
        VALUES(?,?,?,?,'classic','active',?,?,?)`,project,user,target,title,at,at,expiry),
      ...evidence.map(e=>q(`INSERT INTO resume_evidence_items(id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at,updated_at)
          VALUES(?,?,?,'experience',?,'manual',1,1,?,?)`,e.id,project,user,e.factText,at,at)),
      q(`INSERT INTO resume_sections_v2(id,project_id,user_id,section_type,content_json,position,created_at,updated_at)
          VALUES(?,?,?,'experience',?,0,?,?)`,section.id,project,user,refs,at,at),
      q(`INSERT INTO resume_versions_v2(id,project_id,user_id,document_json,version,created_at) VALUES(?,?,?,?,1,?)`,version,project,user,JSON.stringify(document),at),
      q(`INSERT INTO cover_letter_projects(id,user_id,resume_version_id,target_id,title,tone,length_code,status,version,created_at,updated_at,delete_at,selected_evidence_ids_json)
         VALUES(?,?,?,?,?,'professional','standard','draft',1,?,?,?,?)`,letter,user,version,target,role+' · Cover letter',at,at,expiry,refs),
      ...evidence.map((e,i)=>{
        const intro=i===0?'I am applying for the '+role+' role'+(company?' at '+company:'')+'. ':''
        const end=i===evidence.length-1?' I would welcome the opportunity to discuss how I could contribute to your team.':''
        const sentence=/[.!?]$/.test(e.factText)?e.factText:e.factText+'.'
        return q(`INSERT INTO cover_letter_sections(id,project_id,user_id,position,section_text,evidence_ids_json,decision,created_at,updated_at)
          VALUES(?,?,?,?,?,?,'pending',?,?)`,sectionId(i),letter,user,i,intro+sentence+end,JSON.stringify([e.id]),at,at)
      }),
      completeStatement(user,key,replay.hash,response,at)
    ])
    return response
  })
}
