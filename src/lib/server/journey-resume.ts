import { JourneyError } from '@/lib/journey-contract';
import { isResumeTemplate, normalizeResumeTemplate, type ResumeTemplate } from '@/lib/resume-templates';
import { buildPdf } from './resume-pipeline';
import { constantTimeEqual } from './crypto';
import { env } from './env';
import { journeyJson, publicJourneyEnabled, requireJourneyAccess, type JourneyDb } from './journey';
import { getCsrfTokenFromHeader } from './session';
import { membership } from './career-access';
import { generateResumePolish } from './resume-polish';

type Row = Record<string, unknown>;
type EvidenceDetails = Record<string, string>;
type EvidenceInput = { id?: string; evidenceType: string; factText: string; details?: EvidenceDetails; sourceType?: string; userAsserted?: boolean; confirmed?: boolean };
type CreateProjectInput = { title: string; targetCareerId: string | null; targetJobId: string | null; atsCandidateIds: string[]; template: ResumeTemplate };
type SectionInput = { id?: string; sectionType: string; evidenceIds: string[]; position: number };
type EvidenceState = { id: string; userAsserted: boolean; confirmed: boolean };
type R2Object = { body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer> };
type ResumeBucket = { put(key: string, value: ArrayBuffer | Uint8Array, options?: unknown): Promise<unknown>; get(key: string): Promise<R2Object | null>; delete(key: string): Promise<void> };

const db = () => env().DB as JourneyDb;
const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
const RESUME_ID = /^[A-Za-z][A-Za-z0-9_-]{7,179}$/;
function fail(code: 'QUOTA_EXHAUSTED' | 'RESOURCE_NOT_FOUND' | 'VERSION_CONFLICT' | 'INVALID_STATE_TRANSITION' | 'IDEMPOTENCY_KEY_REQUIRED' | 'JSON_REQUIRED', status: number): never {
  throw new JourneyError(code, status);
}

function requireFlag(): void {
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) throw new JourneyError('FEATURE_DISABLED', 404);
}

function bucket(): ResumeBucket {
  const value = env().RESUME_BUCKET as ResumeBucket | undefined;
  if (!value) throw new JourneyError('INVALID_STATE_TRANSITION', 503);
  return value;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseArray(value: unknown): unknown[] {
  try { const parsed = JSON.parse(String(value || '[]')); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function parseDetails(value: unknown): EvidenceDetails | null {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length > 24 || entries.some(([name, field]) => !/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(name) || typeof field !== 'string' || field.length > 1000)) return null;
    return Object.fromEntries(entries) as EvidenceDetails;
  } catch { return null; }
}

function key(request: Request): string {
  const value = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(value)) fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  return value;
}

async function rateLimit(userId: string, action: string, limit = 120): Promise<void> {
  const windowStart = Math.floor(Date.now() / 60_000) * 60;
  const row = await db().prepare(`INSERT INTO growth_rate_limits (user_key,action_code,window_start,request_count,updated_at)
    VALUES (?,?,?,1,?) ON CONFLICT(user_key,action_code,window_start) DO UPDATE SET request_count=request_count+1,updated_at=excluded.updated_at
    WHERE request_count<? RETURNING request_count`).bind(userId, action, windowStart, now(), limit).first<Row>();
  if (!row) throw new JourneyError('INVALID_STATE_TRANSITION', 429);
}

function title(value: unknown): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > 160) fail('JSON_REQUIRED', 422);
  return result;
}

function strictObject(value: unknown, allowed: readonly string[], required: readonly string[] = []): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('JSON_REQUIRED', 422);
  const body = value as Row;
  const keys = Object.keys(body);
  if (keys.some((name) => !allowed.includes(name)) || required.some((name) => !Object.prototype.hasOwnProperty.call(body, name))) fail('JSON_REQUIRED', 422);
  return body;
}

export function validateCreateResumeProjectInput(value: unknown): CreateProjectInput {
  const body = strictObject(value, ['title', 'targetCareerId', 'targetJobId', 'atsCandidateIds', 'template'], ['title']);
  const optionalId = (field: 'targetCareerId' | 'targetJobId'): string | null => {
    const raw = body[field];
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'string') fail('JSON_REQUIRED', 422);
    const normalized = raw.trim();
    if (!RESUME_ID.test(normalized)) fail('JSON_REQUIRED', 422);
    return normalized;
  };
  let atsCandidateIds: string[] = [];
  if (body.atsCandidateIds !== undefined) {
    if (!Array.isArray(body.atsCandidateIds)) fail('JSON_REQUIRED', 422);
    atsCandidateIds = body.atsCandidateIds.map((raw) => {
      if (typeof raw !== 'string') fail('JSON_REQUIRED', 422);
      const normalized = raw.trim();
      if (!RESUME_ID.test(normalized)) fail('JSON_REQUIRED', 422);
      return normalized;
    });
  }
  if (atsCandidateIds.length > 50 || new Set(atsCandidateIds).size !== atsCandidateIds.length) fail('JSON_REQUIRED', 422);
  const template = body.template === undefined ? 'modern' : body.template;
  if (!isResumeTemplate(template)) fail('JSON_REQUIRED', 422);
  return { title: title(body.title), targetCareerId: optionalId('targetCareerId'), targetJobId: optionalId('targetJobId'), atsCandidateIds, template };
}

export function formatResumeEtag(version: number): string {
  if (!Number.isSafeInteger(version) || version < 1) fail('VERSION_CONFLICT', 409);
  return `"${version}"`;
}

export function parseResumeEtag(value: string | null): number {
  const match = /^(?:W\/)?"([1-9]\d*)"$/.exec(value || '');
  const version = match ? Number(match[1]) : Number.NaN;
  if (!Number.isSafeInteger(version)) fail('VERSION_CONFLICT', 409);
  return version;
}

function expectedVersion(request: Request): number {
  return parseResumeEtag(request.headers.get('if-match'));
}

export function assertResumeCsrf(request: Request, sessionToken: string): void {
  const cookieToken = getCsrfTokenFromHeader(request) || '';
  const headerToken = request.headers.get('x-csrf-token') || '';
  if (!sessionToken || !cookieToken || !headerToken || !constantTimeEqual(sessionToken, cookieToken) || !constantTimeEqual(sessionToken, headerToken)) {
    throw new JourneyError('CSRF_REJECTED', 403);
  }
}

export function projectDto(row: Row): Row {
  const dto: Row = { id: row.id, targetCareerId: row.target_career_id || null, targetJobId: row.target_job_id || null, title: row.title, template: isResumeTemplate(row.selected_template) ? row.selected_template : 'modern', status: row.status, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at, deleteAt: row.delete_at };
  if (row.has_full_name === undefined) return dto;
  const steps = [Number(row.has_full_name) > 0, Number(row.has_contact) > 0, Number(row.has_target_role) > 0, Number(row.has_content) > 0];
  const readyCount = steps.filter(Boolean).length;
  const hasCurrentExport = Number(row.has_current_export) > 0;
  const hasExport = Number(row.has_export) > 0;
  const pdfStatus = hasCurrentExport ? 'pdf_ready' : hasExport ? 'needs_update' : readyCount === steps.length ? 'ready_to_generate' : 'not_generated';
  const next = !steps[0] ? 'Add your full name' : !steps[1] ? 'Add an email address or phone number' : !steps[2] ? 'Add a target role' : !steps[3] ? 'Add at least one content section' : hasCurrentExport ? 'Review your generated resume' : hasExport ? 'Update your generated resume' : 'Confirm your information before generating';
  return { ...dto, targetRole: row.target_role || null, readiness: { readyCount, total: steps.length, next }, pdfStatus };
}
function evidenceDto(row: Row): Row {
  const version = Number(row.version || 1);
  return { id: row.id, evidenceType: row.evidence_type, factText: row.fact_text, details: parseDetails(row.details_json), sourceType: row.source_type, userAsserted: Boolean(row.user_asserted), confirmed: Boolean(row.confirmed), version, etag: formatResumeEtag(version), createdAt: row.created_at, updatedAt: row.updated_at || row.created_at };
}
function sectionDto(row: Row): Row {
  const content = parseArray(row.content_json);
  return { id: row.id, sectionType: row.section_type, evidenceIds: content, position: Number(row.position), version: Number(row.version), updatedAt: row.updated_at };
}
function suggestionDto(row: Row): Row {
  const version = Number(row.version);
  return { id: row.id, suggestionText: row.suggestion_text, evidenceIds: parseArray(row.evidence_ids_json), decision: row.decision, version, etag: formatResumeEtag(version), updatedAt: row.updated_at };
}

export function assertAcceptedSuggestion(decision: string, evidenceIds: string[]): void {
  if (decision === 'accepted' && evidenceIds.length === 0) fail('INVALID_STATE_TRANSITION', 422);
}

export function assertVersionEvidence(evidence: EvidenceState[]): void {
  if (evidence.some((item) => item.userAsserted && !item.confirmed)) fail('INVALID_STATE_TRANSITION', 422);
}

export function resumeRetention(at = new Date()): { privateDeleteAt: string; exportDeleteAt: string; downloadExpiresAt: string } {
  const plus = (milliseconds: number) => new Date(at.getTime() + milliseconds).toISOString();
  return { privateDeleteAt: plus(30 * 86_400_000), exportDeleteAt: plus(7 * 86_400_000), downloadExpiresAt: plus(15 * 60_000) };
}

async function ownedProject(userId: string, projectId: string): Promise<Row> {
  const row = await db().prepare(`SELECT * FROM resume_projects_v2 WHERE id=? AND user_id=?
    AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1`).bind(projectId, userId, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  return row;
}

async function requireOwnedTarget(userId: string, targetId: string | null, targetType: 'career' | 'job'): Promise<void> {
  if (!targetId) return;
  const row = await db().prepare(`SELECT target_id FROM journey_targets
    WHERE target_id=? AND user_id=? AND target_type=? AND delete_at>? LIMIT 1`)
    .bind(targetId, userId, targetType, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
}

const IDEMPOTENCY_LEASE_MS = 5 * 60_000;
const IDEMPOTENCY_RETENTION_MS = 15 * 60_000;

type ReplayClaim = { replay: Row | null; hash: string; leaseToken: string };

async function replayResourceExists(userId: string, operation: string, response: Row, at: string): Promise<boolean> {
  let statement: ReturnType<JourneyDb['prepare']> | null = null;
  if (operation === 'project-create' || operation.startsWith('project-patch:') || operation.startsWith('draft:') || operation.startsWith('polish:')) {
    const projectId = String(response.projectId || response.id || (response.project as Row | undefined)?.id || '');
    statement = db().prepare(`SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=?
      AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1`).bind(projectId, userId, at);
  } else if (operation.startsWith('evidence-confirm:')) {
    statement = db().prepare(`SELECT 1 FROM resume_evidence_items e JOIN resume_projects_v2 p ON p.id=e.project_id AND p.user_id=e.user_id
      WHERE e.id=? AND e.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
      .bind(operation.slice('evidence-confirm:'.length), userId, at);
  } else if (operation.startsWith('suggestion-patch:')) {
    statement = db().prepare(`SELECT 1 FROM resume_suggestions_v2 s JOIN resume_projects_v2 p ON p.id=s.project_id AND p.user_id=s.user_id
      WHERE s.id=? AND s.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
      .bind(operation.slice('suggestion-patch:'.length), userId, at);
  } else if (operation.startsWith('version:')) {
    statement = db().prepare(`SELECT 1 FROM resume_versions_v2 v JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
      WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
      .bind(String(response.id || ''), userId, at);
  } else if (operation.startsWith('export:')) {
    statement = db().prepare(`SELECT 1 FROM resume_exports_v2 e JOIN resume_projects_v2 p ON p.id=e.project_id AND p.user_id=e.user_id
      WHERE e.id=? AND e.user_id=? AND e.status='ready' AND e.revoked_at IS NULL AND e.download_token_hash IS NOT NULL
        AND e.download_expires_at>? AND e.object_delete_at>? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
      .bind(String(response.id || ''), userId, at, at, at);
  } else if (operation.startsWith('project-delete:')) {
    statement = db().prepare("SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND status='deletion_requested' LIMIT 1")
      .bind(operation.slice('project-delete:'.length), userId);
  }
  return statement ? Boolean(await statement.first<Row>()) : false;
}

async function replayJob(userId: string, operation: string, requestKey: string, payload: unknown): Promise<ReplayClaim> {
  const requestHash = await sha256(JSON.stringify({ operation, payload }));
  const at = now();
  const retentionCutoff = new Date(Date.now() - IDEMPOTENCY_RETENTION_MS).toISOString();
  await db().prepare('DELETE FROM resume_idempotency_v2 WHERE updated_at<=?').bind(retentionCutoff).run();
  const leaseToken = id('resume_lease');
  const claimed = await db().prepare(`INSERT OR IGNORE INTO resume_idempotency_v2
    (user_id,idempotency_key,operation,request_hash,status,lease_token,response_json,created_at,updated_at)
    VALUES (?,?,?,?,'pending',?,NULL,?,?)`).bind(userId, requestKey, operation, requestHash, leaseToken, at, at).run();
  if (Number(claimed.meta?.changes || 0) === 1) return { replay: null, hash: requestHash, leaseToken };
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const existing = await db().prepare('SELECT operation,request_hash,status,lease_token,response_json,updated_at FROM resume_idempotency_v2 WHERE user_id=? AND idempotency_key=? LIMIT 1')
      .bind(userId, requestKey).first<Row>();
    if (!existing || existing.operation !== operation || existing.request_hash !== requestHash) fail('VERSION_CONFLICT', 409);
    if (existing.status === 'completed' && existing.response_json) {
      const response = JSON.parse(String(existing.response_json)) as Row;
      if (await replayResourceExists(userId, operation, response, at)) return { replay: response, hash: requestHash, leaseToken: String(existing.lease_token) };
      await db().prepare(`DELETE FROM resume_idempotency_v2 WHERE user_id=? AND idempotency_key=?
        AND request_hash=? AND lease_token=? AND status='completed'`).bind(userId, requestKey, requestHash, String(existing.lease_token)).run();
      return replayJob(userId, operation, requestKey, payload);
    }
    const updatedAt = Date.parse(String(existing.updated_at || ''));
    if (Number.isFinite(updatedAt) && updatedAt <= Date.now() - IDEMPOTENCY_LEASE_MS) {
      const takeoverAt = now();
      const takeover = await db().prepare(`UPDATE resume_idempotency_v2 SET lease_token=?,updated_at=?
        WHERE user_id=? AND idempotency_key=? AND operation=? AND request_hash=? AND status='pending' AND lease_token=? AND updated_at=?`)
        .bind(leaseToken, takeoverAt, userId, requestKey, operation, requestHash, String(existing.lease_token), String(existing.updated_at)).run();
      if (Number(takeover.meta?.changes || 0) === 1) return { replay: null, hash: requestHash, leaseToken };
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  fail('VERSION_CONFLICT', 409);
}

function completeJobStatement(userId: string, requestKey: string, requestHash: string, leaseToken: string, response: Row, at = now()) {
  return db().prepare(`UPDATE resume_idempotency_v2 SET status='completed',response_json=?,updated_at=?
    WHERE user_id=? AND idempotency_key=? AND request_hash=? AND lease_token=? AND status='pending'`)
    .bind(JSON.stringify(response), at, userId, requestKey, requestHash, leaseToken);
}

async function runAtomic(statements: ReturnType<JourneyDb['prepare']>[], userId: string, requestKey: string, requestHash: string, leaseToken: string): Promise<void> {
  if (!db().batch) { await releaseJob(userId, requestKey, requestHash, leaseToken); throw new JourneyError('INVALID_STATE_TRANSITION', 503, 'Atomic D1 batch support is required.'); }
  const at = now();
  const fence = db().prepare(`INSERT INTO resume_lease_fences
    (id,user_id,idempotency_key,request_hash,lease_token,created_at,delete_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(id('resume_fence'), userId, requestKey, requestHash, leaseToken, at, new Date(Date.now() + IDEMPOTENCY_RETENTION_MS).toISOString());
  try { await db().batch!([fence, ...statements]); }
  catch (error) {
    await releaseJob(userId, requestKey, requestHash, leaseToken);
    if (/resume_(?:lease_lost|project_version_conflict|idempotency_effect_missing)|UNIQUE constraint failed/.test(String(error))) fail('VERSION_CONFLICT', 409);
    throw error;
  }
}

async function releaseJob(userId: string, requestKey: string, requestHash: string, leaseToken: string): Promise<void> {
  await db().prepare("DELETE FROM resume_idempotency_v2 WHERE user_id=? AND idempotency_key=? AND request_hash=? AND lease_token=? AND status='pending'")
    .bind(userId, requestKey, requestHash, leaseToken).run().catch(() => undefined);
}

async function withClaim<T>(userId: string, requestKey: string, requestHash: string, leaseToken: string, operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) { await releaseJob(userId, requestKey, requestHash, leaseToken); throw error; }
}

export async function listResumeProjects(request: Request): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_list');
  if (new URL(request.url).searchParams.get('include') === 'ats-candidates') {
    const [rows, targets] = await Promise.all([
      db().prepare(`SELECT s.id,s.proposed_text,s.source_text,s.analysis_id,s.decided_at
        FROM suggestions s JOIN analyses a ON a.id=s.analysis_id
        WHERE a.owner_user_id=? AND a.status!='deleted' AND s.decision='accepted'
        ORDER BY s.decided_at DESC LIMIT 100`).bind(session.userId).all<Row>(),
      db().prepare(`SELECT target_id,target_type,career_entry_id,role_title,company_name,version,updated_at
        FROM journey_targets WHERE user_id=? AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>(),
    ]);
    return {
      candidates: rows.results.map((row) => ({ id: row.id, factText: row.proposed_text || row.source_text, sourceType: 'ats_confirmed', sourceId: row.analysis_id, confirmedAt: row.decided_at })),
      targets: targets.results.map((row) => ({ targetId: row.target_id, targetType: row.target_type, careerEntryId: row.career_entry_id, roleTitle: row.role_title, companyName: row.company_name, version: Number(row.version), updatedAt: row.updated_at })),
    };
  }
  const activeAt = now();
  const rows = await db().prepare(`SELECT p.*,
      COALESCE(
        (SELECT NULLIF(TRIM(json_extract(e.details_json,'$.targetRole')),'') FROM resume_evidence_items e WHERE e.project_id=p.id AND e.user_id=p.user_id AND e.evidence_type='profile' ORDER BY e.updated_at DESC LIMIT 1),
        (SELECT t.role_title FROM journey_targets t WHERE t.target_id=COALESCE(p.target_job_id,p.target_career_id) AND t.user_id=p.user_id LIMIT 1)
      ) AS target_role,
      EXISTS(SELECT 1 FROM resume_evidence_items e WHERE e.project_id=p.id AND e.user_id=p.user_id AND e.evidence_type='profile' AND NULLIF(TRIM(json_extract(e.details_json,'$.fullName')),'') IS NOT NULL) AS has_full_name,
      EXISTS(SELECT 1 FROM resume_evidence_items e WHERE e.project_id=p.id AND e.user_id=p.user_id AND e.evidence_type='profile' AND (NULLIF(TRIM(json_extract(e.details_json,'$.email')),'') IS NOT NULL OR NULLIF(TRIM(json_extract(e.details_json,'$.phone')),'') IS NOT NULL)) AS has_contact,
      CASE WHEN COALESCE(
        (SELECT NULLIF(TRIM(json_extract(e.details_json,'$.targetRole')),'') FROM resume_evidence_items e WHERE e.project_id=p.id AND e.user_id=p.user_id AND e.evidence_type='profile' ORDER BY e.updated_at DESC LIMIT 1),
        (SELECT t.role_title FROM journey_targets t WHERE t.target_id=COALESCE(p.target_job_id,p.target_career_id) AND t.user_id=p.user_id LIMIT 1)
      ) IS NOT NULL THEN 1 ELSE 0 END AS has_target_role,
      EXISTS(SELECT 1 FROM resume_evidence_items e WHERE e.project_id=p.id AND e.user_id=p.user_id AND e.evidence_type IN ('summary','skills','experience','project','projects','education','certification','language','award','custom') AND LENGTH(TRIM(e.fact_text))>0) AS has_content,
      EXISTS(SELECT 1 FROM resume_exports_v2 x WHERE x.project_id=p.id AND x.user_id=p.user_id AND x.status='ready' AND x.revoked_at IS NULL AND x.object_delete_at>?) AS has_export,
      EXISTS(SELECT 1 FROM resume_exports_v2 x JOIN resume_versions_v2 v ON v.id=x.version_id AND v.project_id=p.id AND v.user_id=p.user_id
        WHERE x.project_id=p.id AND x.user_id=p.user_id AND x.status='ready' AND x.revoked_at IS NULL AND x.object_delete_at>?
          AND v.id=(SELECT newest.id FROM resume_versions_v2 newest WHERE newest.project_id=p.id AND newest.user_id=p.user_id ORDER BY newest.version DESC LIMIT 1)
          AND v.created_at>=p.updated_at) AS has_current_export
    FROM resume_projects_v2 p WHERE p.user_id=? AND p.status NOT IN ('deletion_requested','deleted')
    AND p.delete_at>? ORDER BY p.updated_at DESC LIMIT 100`).bind(activeAt, activeAt, session.userId, activeAt).all<Row>();
  return { projects: rows.results.map(projectDto) };
}

export async function createResumeProject(request: Request): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const input = validateCreateResumeProjectInput(await journeyJson(request));
  const replay = await replayJob(session.userId, 'project-create', requestKey, input);
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_create', 20);
  await requireOwnedTarget(session.userId, input.targetCareerId, 'career');
  await requireOwnedTarget(session.userId, input.targetJobId, 'job');
  const candidates: Row[] = [];
  for (const candidateId of input.atsCandidateIds) {
    const candidate = await db().prepare(`SELECT s.id,s.proposed_text,s.source_text FROM suggestions s JOIN analyses a ON a.id=s.analysis_id
      WHERE s.id=? AND a.owner_user_id=? AND a.status!='deleted' AND s.decision='accepted' LIMIT 1`).bind(candidateId, session.userId).first<Row>();
    if (!candidate) fail('RESOURCE_NOT_FOUND', 404);
    candidates.push(candidate);
  }
  const projectId = id('resume_project');
  const at = now();
  const deleteAt = resumeRetention(new Date(at)).privateDeleteAt;
  const statements: ReturnType<JourneyDb['prepare']>[] = [
    db().prepare(`INSERT INTO resume_projects_v2 (id,user_id,target_career_id,target_job_id,title,selected_template,status,version,created_at,updated_at,delete_at)
      VALUES (?,?,?,?,?,?,'draft',1,?,?,?)`).bind(projectId, session.userId, input.targetCareerId, input.targetJobId, input.title, input.template, at, at, deleteAt),
  ];
  for (const candidate of candidates) {
    statements.push(db().prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at,version,updated_at)
      VALUES (?,?,?,'experience',?,?,0,1,?,1,?)`).bind(id('resume_evidence'), projectId, session.userId, String(candidate.proposed_text || candidate.source_text), `ats_confirmed:${candidate.id}`, at, at));
  }
  const response = { id: projectId, project: { id: projectId, targetCareerId: input.targetCareerId, targetJobId: input.targetJobId, title: input.title, template: input.template, status: 'draft', version: 1, createdAt: at, updatedAt: at }, copiedEvidenceCount: candidates.length };
  statements.push(completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, response, at));
  await runAtomic(statements, session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

export async function getResumeProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_read');
  const project = await ownedProject(session.userId, projectId);
  const [evidence, sections, suggestions, versions, exports] = await Promise.all([
    db().prepare('SELECT * FROM resume_evidence_items WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>(),
    db().prepare('SELECT * FROM resume_sections_v2 WHERE project_id=? AND user_id=? ORDER BY position,id').bind(projectId, session.userId).all<Row>(),
    db().prepare('SELECT * FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>(),
    db().prepare('SELECT id,version,created_at FROM resume_versions_v2 WHERE project_id=? AND user_id=? ORDER BY version DESC LIMIT 50').bind(projectId, session.userId).all<Row>(),
    db().prepare(`SELECT id,version_id,status,object_delete_at,created_at FROM resume_exports_v2 WHERE project_id=? AND user_id=?
      AND revoked_at IS NULL AND object_delete_at>? ORDER BY created_at DESC LIMIT 50`).bind(projectId, session.userId, now()).all<Row>(),
  ]);
  return { $etag: formatResumeEtag(Number(project.version)), project: projectDto(project), evidence: evidence.results.map(evidenceDto), sections: sections.results.map(sectionDto), suggestions: suggestions.results.map(suggestionDto), versions: versions.results.map((row) => ({ id: row.id, version: Number(row.version), createdAt: row.created_at })), exports: exports.results.map((row) => ({ id: row.id, versionId: row.version_id, status: row.status, objectDeleteAt: row.object_delete_at, createdAt: row.created_at })) };
}

export async function patchResumeProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), ['title', 'status', 'template']);
  if (!Object.keys(body).length) fail('JSON_REQUIRED', 422);
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `project-patch:${projectId}`, requestKey, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_update', 60);
  const current = await ownedProject(session.userId, projectId);
  const nextTitle = body.title === undefined ? String(current.title) : title(body.title);
  const nextStatus = body.status === undefined ? String(current.status) : String(body.status);
  const nextTemplate = body.template === undefined ? normalizeResumeTemplate(String(current.selected_template || 'modern')) : normalizeResumeTemplate(body.template);
  if (body.template !== undefined && body.template !== nextTemplate) fail('JSON_REQUIRED', 422);
  if (!['draft', 'active', 'archived'].includes(nextStatus)) fail('JSON_REQUIRED', 422);
  const at = now();
  const writeToken = id('resume_write');
  const response = { id: projectId, $etag: formatResumeEtag(expected + 1), project: { id: projectId, title: nextTitle, status: nextStatus, template: nextTemplate, version: expected + 1, updatedAt: at } };
  await runAtomic([
    db().prepare(`UPDATE resume_projects_v2 SET title=?,status=?,selected_template=?,version=version+1,updated_at=?,draft_write_token=?
      WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`)
      .bind(nextTitle, nextStatus, nextTemplate, at, writeToken, projectId, session.userId, expected, at),
    completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at),
  ], session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

const DRAFT_KEYS = new Set(['evidence', 'sections', 'template']);
const EVIDENCE_KEYS = new Set(['id', 'evidenceType', 'factText', 'details', 'sourceType', 'userAsserted', 'confirmed']);
const SECTION_KEYS = new Set(['id', 'sectionType', 'evidenceIds', 'position']);

export function validateResumeDraftInput(body: Row): { evidence: EvidenceInput[]; sections: SectionInput[]; template?: ResumeTemplate } {
  strictObject(body, [...DRAFT_KEYS], ['evidence', 'sections']);
  if (!Array.isArray(body.evidence) || !Array.isArray(body.sections) || body.evidence.length > 100 || body.sections.length > 20) fail('JSON_REQUIRED', 422);
  const evidenceRows = body.evidence as unknown[];
  const sectionRows = body.sections as unknown[];
  const evidence = evidenceRows.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('JSON_REQUIRED', 422);
    const item = raw as Row;
    if (Object.keys(item).some((name) => !EVIDENCE_KEYS.has(name))) fail('JSON_REQUIRED', 422);
    const evidenceType = typeof item.evidenceType === 'string' ? item.evidenceType.trim() : '';
    const factText = typeof item.factText === 'string' ? item.factText.trim() : '';
    const details = item.details === undefined ? undefined : parseDetails(item.details);
    if (item.details !== undefined && details === null) fail('JSON_REQUIRED', 422);
    if (item.sourceType !== undefined && typeof item.sourceType !== 'string') fail('JSON_REQUIRED', 422);
    if (item.userAsserted !== undefined && typeof item.userAsserted !== 'boolean') fail('JSON_REQUIRED', 422);
    if (item.confirmed !== undefined && typeof item.confirmed !== 'boolean') fail('JSON_REQUIRED', 422);
    const sourceType = typeof item.sourceType === 'string' ? item.sourceType.trim() : 'user_asserted';
    if (!/^[a-z_]{2,40}$/.test(evidenceType) || !factText || factText.length > 4000 || !sourceType || sourceType.length > 180) fail('JSON_REQUIRED', 422);
    const userAsserted = sourceType === 'user_asserted' || item.userAsserted === true;
    const evidenceId = typeof item.id === 'string' ? item.id : id('resume_evidence');
    if (!RESUME_ID.test(evidenceId)) fail('JSON_REQUIRED', 422);
    // User-asserted text is always persisted unconfirmed first. Confirmation is a separate mutation.
    return { id: evidenceId, evidenceType, factText, ...(details ? { details } : {}), sourceType, userAsserted, confirmed: userAsserted ? false : item.confirmed === true };
  });
  const ids = new Set(evidence.map((item) => item.id).filter(Boolean));
  if (ids.size !== evidence.length) fail('JSON_REQUIRED', 422);
  const sections = sectionRows.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('JSON_REQUIRED', 422);
    const item = raw as Row;
    if (Object.keys(item).some((name) => !SECTION_KEYS.has(name))) fail('JSON_REQUIRED', 422);
    const sectionType = typeof item.sectionType === 'string' ? item.sectionType.trim() : '';
    if (!Array.isArray(item.evidenceIds) || item.evidenceIds.some((value) => typeof value !== 'string') || typeof item.position !== 'number') fail('JSON_REQUIRED', 422);
    const evidenceIds = item.evidenceIds as string[];
    const position = item.position;
    const sectionId = typeof item.id === 'string' ? item.id : id('resume_section');
    if (!RESUME_ID.test(sectionId) || !/^[a-z_]{2,40}$/.test(sectionType) || !Number.isInteger(position) || position < 0 || evidenceIds.some((value) => !ids.has(value)) || new Set(evidenceIds).size !== evidenceIds.length) fail('JSON_REQUIRED', 422);
    return { id: sectionId, sectionType, evidenceIds, position };
  });
  const allReferences = sections.flatMap((item) => item.evidenceIds);
  if (new Set(sections.map((item) => item.id)).size !== sections.length || new Set(sections.map((item) => item.position)).size !== sections.length || new Set(allReferences).size !== allReferences.length) fail('JSON_REQUIRED', 422);
  if (body.template !== undefined && !isResumeTemplate(body.template)) fail('JSON_REQUIRED', 422);
  return { evidence, sections, ...(body.template === undefined ? {} : { template: body.template as ResumeTemplate }) };
}

export function resolveResumeDraftTemplate(requested: ResumeTemplate | undefined, persisted: unknown): ResumeTemplate {
  if (requested) return requested;
  return isResumeTemplate(persisted) ? persisted : 'modern';
}

export function validateResumeVersionInput(value: unknown): { accuracyConfirmed: true } {
  const body = strictObject(value, ['accuracyConfirmed'], ['accuracyConfirmed']);
  if (body.accuracyConfirmed !== true) fail('JSON_REQUIRED', 422);
  return { accuracyConfirmed: true };
}

export function normalizeResumeEvidenceForSave(input: EvidenceInput[], existing: Row[]): EvidenceInput[] {
  const existingById = new Map(existing.map((item) => [String(item.id), item]));
  return input.map((item) => {
    const prior = item.id ? existingById.get(item.id) : undefined;
    const unchanged = prior
      && String(prior.fact_text) === item.factText
      && String(prior.evidence_type) === item.evidenceType
      && String(prior.details_json || '') === (item.details ? JSON.stringify(item.details) : '');
    if (unchanged) {
      return {
        ...item,
        sourceType: String(prior.source_type || 'user_asserted'),
        userAsserted: Boolean(prior.user_asserted),
        confirmed: Boolean(prior.confirmed),
      };
    }
    return { ...item, sourceType: 'user_asserted', userAsserted: true, confirmed: false };
  });
}

export function resumeEvidenceVersionForSave(item: EvidenceInput, prior: Row | undefined): number {
  if (!prior) return 1;
  const current = Number(prior.version);
  if (!Number.isSafeInteger(current) || current < 1) fail('INVALID_STATE_TRANSITION', 500);
  const unchanged = String(prior.fact_text) === item.factText
    && String(prior.evidence_type) === item.evidenceType
    && String(prior.details_json || '') === (item.details ? JSON.stringify(item.details) : '');
  return unchanged ? current : current + 1;
}

export type ResumePolishSource = { id: string; evidenceType: string; factText: string };
export type ResumePolishLineage = { evidenceId: string; bulletIndex: number | null };
const BULLET_SUGGESTION = /^\[aict-bullet:(\d+)\]\n([\s\S]+)$/;

export function expandResumePolishEvidence(rows: Row[]): { source: ResumePolishSource[]; lineage: Map<string, ResumePolishLineage> } {
  const source: ResumePolishSource[] = [];
  const lineage = new Map<string, ResumePolishLineage>();
  for (const row of rows) {
    const evidenceId = String(row.id);
    const evidenceType = String(row.evidence_type);
    const details = parseDetails(row.details_json);
    const bullets = evidenceType === 'experience' ? String(details?.highlights || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean) : [];
    if (bullets.length) {
      bullets.forEach((factText, bulletIndex) => {
        const syntheticId = `${evidenceId}__bullet_${bulletIndex}`;
        source.push({ id: syntheticId, evidenceType: 'achievement', factText });
        lineage.set(syntheticId, { evidenceId, bulletIndex });
      });
    } else if (evidenceType !== 'experience') {
      source.push({ id: evidenceId, evidenceType, factText: String(row.fact_text) });
      lineage.set(evidenceId, { evidenceId, bulletIndex: null });
    }
  }
  return { source, lineage };
}

function applyAcceptedWording(row: Row, accepted: Row[]): Row {
  let factText = String(row.fact_text || '');
  let details = parseDetails(row.details_json);
  for (const suggestion of accepted) {
    const value = String(suggestion.suggestion_text || '');
    const marker = value.match(BULLET_SUGGESTION);
    if (!marker) { factText = value; continue; }
    const index = Number(marker[1]);
    const replacement = marker[2].trim();
    const bullets = String(details?.highlights || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (!bullets[index]) fail('INVALID_STATE_TRANSITION', 422);
    bullets[index] = replacement;
    details = { ...(details || {}), highlights: bullets.join('\n') };
  }
  if (String(row.evidence_type) === 'experience' && details) {
    factText = [details.role, details.employer, details.location, details.startDate || details.dates, details.current === 'true' ? 'Present' : details.endDate, details.highlights]
      .map((value) => String(value || '').trim()).filter(Boolean).join('\n');
  }
  return { ...row, fact_text: factText, details_json: details ? JSON.stringify(details) : row.details_json };
}

export function selectVersionDocument(evidence: Row[], sections: Row[], suggestions: Row[]): { evidence: Row[]; sections: Row[]; acceptedSuggestions: Row[] } {
  if (suggestions.some((item) => item.decision === 'pending')) throw new JourneyError('INVALID_STATE_TRANSITION', 409, 'Review each AI wording option before generating your resume.');
  const acceptedSuggestions = suggestions.filter((item) => item.decision === 'accepted');
  const acceptedByEvidence = new Map<string, Row[]>();
  for (const suggestion of acceptedSuggestions) {
    const lineage = parseArray(suggestion.evidence_ids_json).filter((value): value is string => typeof value === 'string');
    assertAcceptedSuggestion('accepted', lineage);
    if (lineage.length !== 1) fail('INVALID_STATE_TRANSITION', 422);
    const existing = acceptedByEvidence.get(lineage[0]) || [];
    const isBullet = BULLET_SUGGESTION.test(String(suggestion.suggestion_text || ''));
    if (!isBullet && existing.length > 0) fail('INVALID_STATE_TRANSITION', 422);
    if (isBullet && existing.some((item) => !BULLET_SUGGESTION.test(String(item.suggestion_text || '')))) fail('INVALID_STATE_TRANSITION', 422);
    const marker = String(suggestion.suggestion_text || '').match(BULLET_SUGGESTION);
    if (marker && existing.some((item) => String(item.suggestion_text || '').match(BULLET_SUGGESTION)?.[1] === marker[1])) fail('INVALID_STATE_TRANSITION', 422);
    acceptedByEvidence.set(lineage[0], [...existing, suggestion]);
  }
  const selectedEvidence = evidence.filter((item) => !Boolean(item.user_asserted) || Boolean(item.confirmed)).map((item) => {
    const accepted = acceptedByEvidence.get(String(item.id));
    return accepted?.length ? applyAcceptedWording(item, accepted) : item;
  });
  const existing = new Set(selectedEvidence.map((item) => String(item.id)));
  if ([...acceptedByEvidence].some(([evidenceId]) => !existing.has(evidenceId))) fail('INVALID_STATE_TRANSITION', 422);
  const selectedSections = sections.map((item) => {
    const evidenceIds = parseArray(item.content_json).filter((value): value is string => typeof value === 'string' && existing.has(value));
    return { ...sectionDto(item), evidenceIds };
  }).filter((item) => (item.evidenceIds as string[]).length > 0);
  if (!selectedEvidence.length || !selectedSections.length) fail('INVALID_STATE_TRANSITION', 422);
  return { evidence: selectedEvidence.map(evidenceDto), sections: selectedSections, acceptedSuggestions: acceptedSuggestions.map((item) => ({ id: item.id, suggestionText: item.suggestion_text, evidenceIds: parseArray(item.evidence_ids_json) })) };
}

export async function saveResumeDraft(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = await journeyJson(request, 512_000);
  const input = validateResumeDraftInput(body);
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `draft:${projectId}`, requestKey, { expected, input });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_draft', 60);
  const current = await ownedProject(session.userId, projectId);
  const template = resolveResumeDraftTemplate(input.template, current.selected_template);
  const existingEvidence = await db().prepare(`SELECT id,evidence_type,fact_text,details_json,source_type,user_asserted,confirmed,version
    FROM resume_evidence_items WHERE project_id=? AND user_id=?`).bind(projectId, session.userId).all<Row>();
  const normalizedEvidence = normalizeResumeEvidenceForSave(input.evidence, existingEvidence.results);
  const existingEvidenceById = new Map(existingEvidence.results.map((item) => [String(item.id), item]));
  const at = now();
  const writeToken = id('resume_write');
  const response = { id: projectId, $etag: formatResumeEtag(expected + 1), projectId, template, version: expected + 1, evidenceCount: normalizedEvidence.length, sectionCount: input.sections.length, updatedAt: at };
  const statements: ReturnType<JourneyDb['prepare']>[] = [
    db().prepare(`UPDATE resume_projects_v2 SET selected_template=?,version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?
      AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(template, at, writeToken, projectId, session.userId, expected, at),
    db().prepare(`DELETE FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? AND EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, writeToken),
    db().prepare(`DELETE FROM resume_sections_v2 WHERE project_id=? AND user_id=? AND EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, writeToken),
    db().prepare(`DELETE FROM resume_evidence_items WHERE project_id=? AND user_id=? AND EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, writeToken),
  ];
  for (const item of normalizedEvidence) {
    statements.push(db().prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,details_json,source_type,user_asserted,confirmed,created_at,version,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`)
      .bind(item.id, projectId, session.userId, item.evidenceType, item.factText, item.details ? JSON.stringify(item.details) : null, item.sourceType, item.userAsserted ? 1 : 0, item.confirmed ? 1 : 0, at, resumeEvidenceVersionForSave(item, existingEvidenceById.get(String(item.id))), at, projectId, session.userId, writeToken));
  }
  for (const item of input.sections) {
    statements.push(db().prepare(`INSERT INTO resume_sections_v2
      (id,project_id,user_id,section_type,content_json,position,version,created_at,updated_at)
      SELECT ?,?,?,?,?,?,1,?,? WHERE EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`)
      .bind(item.id, projectId, session.userId, item.sectionType, JSON.stringify(item.evidenceIds), item.position, at, at, projectId, session.userId, writeToken));
  }
  statements.push(completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at));
  await runAtomic(statements, session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

export async function polishResumeDraft(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), []);
  const expected = expectedVersion(request);
  const operation = `polish:${projectId}`;
  const replay = await replayJob(session.userId, operation, requestKey, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
    await rateLimit(session.userId, 'resume_v2_polish', 10);
    const project = await ownedProject(session.userId, projectId);
    if (Number(project.version) !== expected) fail('VERSION_CONFLICT', 409);
    const evidence = await db().prepare(`SELECT id,evidence_type,fact_text,details_json FROM resume_evidence_items
      WHERE project_id=? AND user_id=? AND evidence_type IN ('summary','experience','project','projects')
        AND length(trim(fact_text))>0 ORDER BY created_at,id LIMIT 100`).bind(projectId, session.userId).all<Row>();
    if (!evidence.results.length) fail('INVALID_STATE_TRANSITION', 422);
    const expanded = expandResumePolishEvidence(evidence.results);
    if (!expanded.source.length) fail('INVALID_STATE_TRANSITION', 422);
    if (expanded.source.length > 100) fail('INVALID_STATE_TRANSITION', 422);
    const pro=await membership(session.userId);
    if(pro && !(await db().prepare('SELECT 1 FROM resume_usage_ledger WHERE subject_key=? AND tailoring_used<tailor_cap').bind(pro.ledger).first())) fail('QUOTA_EXHAUSTED',403);
    const generated = await generateResumePolish(expanded.source, env());
    const at = now();
    const writeToken = id('resume_polish');
    const nextVersion = expected + 1;
    const suggestions = generated.map((item) => {
      const lineage = expanded.lineage.get(item.evidenceId);
      if (!lineage) fail('INVALID_STATE_TRANSITION', 500);
      return { id: id('resume_suggestion'), evidenceIds: [lineage.evidenceId], suggestionText: lineage.bulletIndex === null ? item.suggestionText : `[aict-bullet:${lineage.bulletIndex}]\n${item.suggestionText}`, decision: 'pending' as const, version: 1 };
    });
    const response = { id: projectId, projectId, $etag: formatResumeEtag(nextVersion), projectVersion: nextVersion, suggestions };
    const statements: ReturnType<JourneyDb['prepare']>[] = [
      db().prepare(`UPDATE resume_projects_v2 SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?
        AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, writeToken, projectId, session.userId, expected, at),
      db().prepare(`DELETE FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? AND EXISTS
        (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND version=? AND draft_write_token=?)`).bind(projectId, session.userId, projectId, session.userId, nextVersion, writeToken),
    ];
    if(pro && suggestions.length) statements.push(db().prepare(`UPDATE resume_usage_ledger SET tailoring_used=tailoring_used+1, updated_at=?
      WHERE subject_key=? AND EXISTS(SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND draft_write_token=?)`)
      .bind(at,pro.ledger,projectId,session.userId,writeToken));
    for (const item of suggestions) {
      statements.push(db().prepare(`INSERT INTO resume_suggestions_v2
        (id,project_id,user_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at)
        SELECT ?,?,?,?,?,'pending',1,?,? WHERE EXISTS
        (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND version=? AND draft_write_token=?)`)
        .bind(item.id, projectId, session.userId, item.suggestionText, JSON.stringify(item.evidenceIds), at, at, projectId, session.userId, nextVersion, writeToken));
    }
    statements.push(completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at));
    await runAtomic(statements, session.userId, requestKey, replay.hash, replay.leaseToken);
    return response;
  });
}

export async function patchResumeEvidence(request: Request, evidenceId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), ['confirmed'], ['confirmed']);
  if (body.confirmed !== true) fail('JSON_REQUIRED', 422);
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `evidence-confirm:${evidenceId}`, requestKey, { expected, confirmed: true });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_evidence_confirm', 60);
  const row = await db().prepare('SELECT * FROM resume_evidence_items WHERE id=? AND user_id=? LIMIT 1').bind(evidenceId, session.userId).first<Row>();
  if (!row) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('RESOURCE_NOT_FOUND', 404); }
  const project = await ownedProject(session.userId, String(row.project_id));
  if (!Boolean(row.user_asserted)) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('INVALID_STATE_TRANSITION', 422); }
  const at = now();
  const nextVersion = expected + 1;
  const nextProjectVersion = Number(project.version) + 1;
  const writeToken = id('resume_write');
  const response = { id: evidenceId, $etag: formatResumeEtag(nextProjectVersion), projectId: row.project_id, projectVersion: nextProjectVersion, evidence: { ...evidenceDto({ ...row, confirmed: 1, version: nextVersion, updated_at: at }), version: nextVersion, etag: formatResumeEtag(nextVersion), updatedAt: at } };
  await runAtomic([
    db().prepare('UPDATE resume_evidence_items SET confirmed=1,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND confirmed=0')
      .bind(at, evidenceId, session.userId, expected),
    db().prepare(`UPDATE resume_projects_v2 SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?
      AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`)
      .bind(at, writeToken, row.project_id, session.userId, Number(project.version), at),
    completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at),
  ], session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

export async function patchResumeSuggestion(request: Request, suggestionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), ['decision'], ['decision']);
  const decision = String(body.decision || '');
  if (!['accepted', 'rejected'].includes(decision)) fail('JSON_REQUIRED', 422);
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `suggestion-patch:${suggestionId}`, requestKey, { expected, decision });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_suggestion', 60);
  const row = await db().prepare(`SELECT * FROM resume_suggestions_v2 WHERE id=? AND user_id=? LIMIT 1`).bind(suggestionId, session.userId).first<Row>();
  if (!row) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('RESOURCE_NOT_FOUND', 404); }
  const project = await ownedProject(session.userId, String(row.project_id));
  const evidenceIds = parseArray(row.evidence_ids_json).filter((value): value is string => typeof value === 'string');
  assertAcceptedSuggestion(decision, evidenceIds);
  if (decision === 'accepted') {
    for (const evidenceId of evidenceIds) {
      const evidence = await db().prepare('SELECT id FROM resume_evidence_items WHERE id=? AND project_id=? AND user_id=? LIMIT 1').bind(evidenceId, row.project_id, session.userId).first<Row>();
      if (!evidence) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('INVALID_STATE_TRANSITION', 422); }
    }
  }
  const at = now();
  const nextProjectVersion = Number(project.version) + 1;
  const writeToken = id('resume_write');
  const response = { id: suggestionId, $etag: formatResumeEtag(nextProjectVersion), projectId: row.project_id, projectVersion: nextProjectVersion, suggestion: { id: suggestionId, decision, evidenceIds, version: expected + 1, etag: formatResumeEtag(expected + 1), updatedAt: at } };
  await runAtomic([
    db().prepare('UPDATE resume_suggestions_v2 SET decision=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?')
      .bind(decision, at, suggestionId, session.userId, expected),
    db().prepare(`UPDATE resume_projects_v2 SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?
      AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`)
      .bind(at, writeToken, row.project_id, session.userId, Number(project.version), at),
    completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at),
  ], session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

export async function createResumeVersion(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = validateResumeVersionInput(await journeyJson(request));
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `version:${projectId}`, requestKey, { expected, body });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_version', 30);
  const project = await ownedProject(session.userId, projectId);
  if (Number(project.version) !== expected) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('VERSION_CONFLICT', 409); }
  const evidence = await db().prepare('SELECT id,user_asserted,confirmed,fact_text,details_json,evidence_type,source_type,version,created_at FROM resume_evidence_items WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>();
  const confirmedEvidence: Row[] = evidence.results.map((row) => ({ ...(row as Row), confirmed: 1, version: Number(row.version || 1) + (Boolean(row.confirmed) ? 0 : 1) }));
  assertVersionEvidence(confirmedEvidence.map((row) => ({ id: String(row.id), userAsserted: Boolean(row.user_asserted), confirmed: true })));
  const suggestions = await db().prepare('SELECT id,suggestion_text,evidence_ids_json,decision FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>();
  const sections = await db().prepare('SELECT id,section_type,content_json,position,version,updated_at FROM resume_sections_v2 WHERE project_id=? AND user_id=? ORDER BY position,id').bind(projectId, session.userId).all<Row>();
  const selected = selectVersionDocument(confirmedEvidence, sections.results, suggestions.results);
  const prior = await db().prepare('SELECT MAX(version) AS version FROM resume_versions_v2 WHERE project_id=? AND user_id=?').bind(projectId, session.userId).first<Row>();
  const versionNumber = Number(prior?.version || 0) + 1;
  const versionId = id('resume_version');
  const document = { projectId, title: project.title, ...selected };
  const at = now();
  const ledgerId = id('journey_usage');
  const nextProjectVersion = expected + 1;
  const writeToken = id('resume_snapshot');
  const response = { id: versionId, $etag: formatResumeEtag(nextProjectVersion), projectId, projectVersion: nextProjectVersion, version: { id: versionId, projectId, version: versionNumber, createdAt: at }, lineage: { evidenceIds: selected.evidence.map((row) => row.id), suggestionIds: selected.acceptedSuggestions.map((row) => row.id) } };
  await runAtomic([
    db().prepare(`UPDATE resume_projects_v2 SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?
      AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, writeToken, projectId, session.userId, expected, at),
    db().prepare(`UPDATE resume_evidence_items SET confirmed=1,version=CASE WHEN confirmed=1 THEN version ELSE version+1 END,updated_at=? WHERE project_id=? AND user_id=? AND EXISTS
      (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND version=? AND draft_write_token=?)`).bind(at, projectId, session.userId, projectId, session.userId, nextProjectVersion, writeToken),
    db().prepare(`INSERT INTO resume_versions_v2 (id,project_id,user_id,document_json,version,created_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND version=? AND draft_write_token=?)`)
      .bind(versionId, projectId, session.userId, JSON.stringify(document), versionNumber, at, projectId, session.userId, nextProjectVersion, writeToken),
    db().prepare(`INSERT INTO journey_usage_ledger (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
      SELECT ?,?,'resume_builder_v2','version',?,?,?,1,'completed',? WHERE EXISTS (
        SELECT 1 FROM resume_projects_v2 WHERE id=? AND user_id=? AND version=? AND draft_write_token=?
      )`).bind(ledgerId, session.userId, versionId, requestKey, replay.hash, at, projectId, session.userId, nextProjectVersion, writeToken),
    completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at),
  ], session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

export async function deleteResumeProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), []);
  const replay = await replayJob(session.userId, `project-delete:${projectId}`, requestKey, body);
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_delete', 20);
  const project = await ownedProject(session.userId, projectId);
  const at = now();
  const writeToken = id('resume_write');
  const response = { id: projectId, deleted: true };
  await runAtomic([
    db().prepare("UPDATE resume_exports_v2 SET revoked_at=?,status='revoked' WHERE project_id=? AND user_id=? AND revoked_at IS NULL").bind(at, projectId, session.userId),
    db().prepare(`UPDATE resume_projects_v2 SET status='deletion_requested',delete_at=?,updated_at=?,draft_write_token=?
      WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted')`)
      .bind(at, at, writeToken, projectId, session.userId, Number(project.version)),
    completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, { ...response, commitToken: writeToken }, at),
  ], session.userId, requestKey, replay.hash, replay.leaseToken);
  return response;
  });
}

function documentText(document: Row): string {
  const evidence = Array.isArray(document.evidence) ? document.evidence as Row[] : [];
  const sections = Array.isArray(document.sections) ? document.sections as Row[] : [];
  const byId = new Map(evidence.map((item) => [String(item.id), String(item.factText || '')]));
  return sections.map((section) => {
    const heading = String(section.sectionType || 'Section').replaceAll('_', ' ').toUpperCase();
    const lines = Array.isArray(section.evidenceIds) ? section.evidenceIds.map((value) => byId.get(String(value))).filter(Boolean) : [];
    // A stored experience is a role, dates and achievements, not a single bullet.
    if (['PROFILE','EXPERIENCE','SUMMARY','EDUCATION','SKILLS'].includes(heading)) return `${heading}\n${lines.join('\n')}`;
    return `${heading}\n${lines.map((line) => `• ${line}`).join('\n')}`;
  }).join('\n\n');
}

export async function createResumeExport(request: Request, versionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  if (typeof session.csrfToken === 'string') assertResumeCsrf(request, session.csrfToken);
  const requestKey = key(request);
  const body = strictObject(await journeyJson(request), ['template']);
  const template = String(body.template || 'modern');
  if (!isResumeTemplate(template)) fail('JSON_REQUIRED', 422);
  const replay = await replayJob(session.userId, `export:${versionId}`, requestKey, { template });
  if (replay.replay) return replay.replay;
  return withClaim(session.userId, requestKey, replay.hash, replay.leaseToken, async () => {
  await rateLimit(session.userId, 'resume_v2_export', 20);
  const version = await db().prepare(`SELECT v.*,p.title,p.status AS project_status,p.delete_at FROM resume_versions_v2 v
    JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
    WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
    .bind(versionId, session.userId, now()).first<Row>();
  if (!version) { await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken); fail('RESOURCE_NOT_FOUND', 404); }
  const document = JSON.parse(String(version.document_json)) as Row;
  const bytes = await buildPdf(documentText(document), template);
  const exportId = id('journey_resume_export');
  const token = `${id('download')}.${crypto.randomUUID().replaceAll('-', '')}`;
  const tokenHash = await sha256(token);
  const deadlines = resumeRetention();
  const objectKey = `journey-r2/resume-builder-v2/${session.userId}/${exportId}.pdf`;
  try {
    await bucket().put(objectKey, bytes, { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { module: 'resume_builder_v2', versionId } });
    const at = now();
    const response = { id: exportId, export: { id: exportId, projectId: version.project_id, versionId, status: 'ready', objectDeleteAt: deadlines.exportDeleteAt, downloadExpiresAt: deadlines.downloadExpiresAt, downloadUrl: `/v1/resume-exports/${exportId}/download?token=${encodeURIComponent(token)}` }, lineage: { projectId: version.project_id, versionId, exportId } };
    await runAtomic([
      db().prepare(`INSERT INTO resume_exports_v2
        (id,project_id,version_id,user_id,r2_key,status,download_token_hash,download_expires_at,object_delete_at,revoked_at,created_at,updated_at)
        SELECT ?,?,?,?,?,'ready',?,?,?,NULL,?,? WHERE EXISTS (
          SELECT 1 FROM resume_versions_v2 v JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
          WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>?
        )`).bind(exportId, version.project_id, versionId, session.userId, objectKey, tokenHash, deadlines.downloadExpiresAt, deadlines.exportDeleteAt, at, at, versionId, session.userId, at),
      db().prepare(`INSERT INTO journey_usage_ledger (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
        VALUES (?,?,'resume_builder_v2','pdf_export',?,?,?,1,'completed',?)`).bind(id('journey_usage'), session.userId, exportId, requestKey, replay.hash, at),
      completeJobStatement(session.userId, requestKey, replay.hash, replay.leaseToken, response, at),
    ], session.userId, requestKey, replay.hash, replay.leaseToken);
    return response;
  } catch (error) {
    await bucket().delete(objectKey).catch(() => undefined);
    await releaseJob(session.userId, requestKey, replay.hash, replay.leaseToken);
    throw error;
  }
  });
}

export async function downloadResumeExport(request: Request, exportId: string): Promise<Response> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_download', 60);
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!token) fail('RESOURCE_NOT_FOUND', 404);
  const tokenHash = await sha256(token);
  const row = await db().prepare(`SELECT e.*,p.status AS project_status,p.delete_at FROM resume_exports_v2 e
    JOIN resume_projects_v2 p ON p.id=e.project_id AND p.user_id=e.user_id
    WHERE e.id=? AND e.user_id=? AND e.download_token_hash=? AND e.status='ready' AND e.revoked_at IS NULL
      AND e.download_expires_at>? AND e.object_delete_at>? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
    .bind(exportId, session.userId, tokenHash, now(), now(), now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  const object = await bucket().get(String(row.r2_key));
  if (!object) fail('RESOURCE_NOT_FOUND', 404);
  return new Response(object.body, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="resume.pdf"', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}
