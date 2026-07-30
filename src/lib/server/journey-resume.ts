import { JourneyError } from '@/lib/journey-contract';
import { buildPdf } from './resume-pipeline';
import { env } from './env';
import { journeyJson, publicJourneyEnabled, requireJourneyAccess, type JourneyDb } from './journey';

type Row = Record<string, unknown>;
type EvidenceInput = { id?: string; evidenceType: string; factText: string; sourceType?: string; userAsserted?: boolean; confirmed?: boolean };
type SectionInput = { id?: string; sectionType: string; evidenceIds: string[]; position: number };
type EvidenceState = { id: string; userAsserted: boolean; confirmed: boolean };
type R2Object = { body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer> };
type ResumeBucket = { put(key: string, value: ArrayBuffer | Uint8Array, options?: unknown): Promise<unknown>; get(key: string): Promise<R2Object | null>; delete(key: string): Promise<void> };

const db = () => env().DB as JourneyDb;
const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
function fail(code: 'RESOURCE_NOT_FOUND' | 'VERSION_CONFLICT' | 'INVALID_STATE_TRANSITION' | 'IDEMPOTENCY_KEY_REQUIRED' | 'JSON_REQUIRED', status: number): never {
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

function expectedVersion(request: Request): number {
  const value = Number(request.headers.get('if-match'));
  if (!Number.isInteger(value) || value < 1) fail('VERSION_CONFLICT', 409);
  return value;
}

function projectDto(row: Row): Row {
  return { id: row.id, targetCareerId: row.target_career_id || null, targetJobId: row.target_job_id || null, title: row.title, status: row.status, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at };
}
function evidenceDto(row: Row): Row {
  return { id: row.id, evidenceType: row.evidence_type, factText: row.fact_text, sourceType: row.source_type, userAsserted: Boolean(row.user_asserted), confirmed: Boolean(row.confirmed), createdAt: row.created_at };
}
function sectionDto(row: Row): Row {
  const content = parseArray(row.content_json);
  return { id: row.id, sectionType: row.section_type, evidenceIds: content, position: Number(row.position), version: Number(row.version), updatedAt: row.updated_at };
}
function suggestionDto(row: Row): Row {
  return { id: row.id, suggestionText: row.suggestion_text, evidenceIds: parseArray(row.evidence_ids_json), decision: row.decision, version: Number(row.version), updatedAt: row.updated_at };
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

async function replayJob(userId: string, operation: string, requestKey: string, payload: unknown): Promise<{ replay: Row | null; hash: string }> {
  const requestHash = await sha256(JSON.stringify({ operation, payload }));
  const existing = await db().prepare('SELECT request_hash,status,response_json FROM resume_generation_jobs_v2 WHERE user_id=? AND idempotency_key=? LIMIT 1')
    .bind(userId, requestKey).first<Row>();
  if (!existing) return { replay: null, hash: requestHash };
  if (existing.request_hash !== requestHash) fail('VERSION_CONFLICT', 409);
  if (existing.status === 'completed' && existing.response_json) return { replay: JSON.parse(String(existing.response_json)) as Row, hash: requestHash };
  fail('VERSION_CONFLICT', 409);
}

async function saveJob(projectId: string, userId: string, requestKey: string, requestHash: string, response: Row): Promise<void> {
  const at = now();
  await db().prepare(`INSERT INTO resume_generation_jobs_v2
    (id,project_id,user_id,idempotency_key,request_hash,status,result_id,response_json,created_at,updated_at)
    VALUES (?,?,?,?,?,'completed',?,?,?,?)`).bind(id('resume_job'), projectId, userId, requestKey, requestHash, response.id || null, JSON.stringify(response), at, at).run();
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
  const rows = await db().prepare(`SELECT * FROM resume_projects_v2 WHERE user_id=? AND status NOT IN ('deletion_requested','deleted')
    AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>();
  return { projects: rows.results.map(projectDto) };
}

export async function createResumeProject(request: Request): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_create', 20);
  const requestKey = key(request);
  const body = await journeyJson(request) as { title?: unknown; targetCareerId?: unknown; targetJobId?: unknown; atsCandidateIds?: unknown };
  const input = {
    title: title(body.title),
    targetCareerId: typeof body.targetCareerId === 'string' && body.targetCareerId ? body.targetCareerId : null,
    targetJobId: typeof body.targetJobId === 'string' && body.targetJobId ? body.targetJobId : null,
    atsCandidateIds: Array.isArray(body.atsCandidateIds) ? body.atsCandidateIds.filter((value): value is string => typeof value === 'string') : [],
  };
  if (input.atsCandidateIds.length > 50 || new Set(input.atsCandidateIds).size !== input.atsCandidateIds.length) fail('JSON_REQUIRED', 422);
  const replay = await replayJob(session.userId, 'project-create', requestKey, input);
  if (replay.replay) return replay.replay;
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
  await db().prepare(`INSERT INTO resume_projects_v2 (id,user_id,target_career_id,target_job_id,title,status,version,created_at,updated_at,delete_at)
    VALUES (?,?,?,?,?,'draft',1,?,?,?)`).bind(projectId, session.userId, input.targetCareerId, input.targetJobId, input.title, at, at, deleteAt).run();
  for (const candidate of candidates) {
    await db().prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at)
      VALUES (?,?,?,'experience',?,?,0,1,?)`).bind(id('resume_evidence'), projectId, session.userId, String(candidate.proposed_text || candidate.source_text), `ats_confirmed:${candidate.id}`, at).run();
  }
  const response = { id: projectId, project: { id: projectId, targetCareerId: input.targetCareerId, targetJobId: input.targetJobId, title: input.title, status: 'draft', version: 1, createdAt: at, updatedAt: at }, copiedEvidenceCount: candidates.length };
  await saveJob(projectId, session.userId, requestKey, replay.hash, response);
  return response;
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
  return { project: projectDto(project), evidence: evidence.results.map(evidenceDto), sections: sections.results.map(sectionDto), suggestions: suggestions.results.map(suggestionDto), versions: versions.results.map((row) => ({ id: row.id, version: Number(row.version), createdAt: row.created_at })), exports: exports.results.map((row) => ({ id: row.id, versionId: row.version_id, status: row.status, objectDeleteAt: row.object_delete_at, createdAt: row.created_at })) };
}

export async function patchResumeProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_update', 60);
  const body = await journeyJson(request) as { title?: unknown; status?: unknown };
  const current = await ownedProject(session.userId, projectId);
  const expected = expectedVersion(request);
  const nextTitle = body.title === undefined ? String(current.title) : title(body.title);
  const nextStatus = body.status === undefined ? String(current.status) : String(body.status);
  if (!['draft', 'active', 'archived'].includes(nextStatus)) fail('JSON_REQUIRED', 422);
  const at = now();
  const result = await db().prepare(`UPDATE resume_projects_v2 SET title=?,status=?,version=version+1,updated_at=?
    WHERE id=? AND user_id=? AND version=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`)
    .bind(nextTitle, nextStatus, at, projectId, session.userId, expected, at).run();
  if (Number(result.meta?.changes || 0) !== 1) fail('VERSION_CONFLICT', 409);
  return { project: { id: projectId, title: nextTitle, status: nextStatus, version: expected + 1, updatedAt: at } };
}

function validateDraft(body: Row): { evidence: EvidenceInput[]; sections: SectionInput[] } {
  if (!Array.isArray(body.evidence) || !Array.isArray(body.sections) || body.evidence.length > 100 || body.sections.length > 20) fail('JSON_REQUIRED', 422);
  const evidenceRows = body.evidence as unknown[];
  const sectionRows = body.sections as unknown[];
  const evidence = evidenceRows.map((raw) => {
    const item = raw as Row;
    const evidenceType = typeof item.evidenceType === 'string' ? item.evidenceType.trim() : '';
    const factText = typeof item.factText === 'string' ? item.factText.trim() : '';
    const sourceType = typeof item.sourceType === 'string' ? item.sourceType.trim() : 'user_asserted';
    if (!/^[a-z_]{2,40}$/.test(evidenceType) || !factText || factText.length > 4000 || sourceType.length > 180) fail('JSON_REQUIRED', 422);
    const userAsserted = sourceType === 'user_asserted' || item.userAsserted === true;
    return { id: typeof item.id === 'string' ? item.id : id('resume_evidence'), evidenceType, factText, sourceType, userAsserted, confirmed: item.confirmed === true };
  });
  const ids = new Set(evidence.map((item) => item.id).filter(Boolean));
  const sections = sectionRows.map((raw) => {
    const item = raw as Row;
    const sectionType = typeof item.sectionType === 'string' ? item.sectionType.trim() : '';
    const evidenceIds = Array.isArray(item.evidenceIds) ? item.evidenceIds.filter((value): value is string => typeof value === 'string') : [];
    const position = Number(item.position);
    if (!/^[a-z_]{2,40}$/.test(sectionType) || !Number.isInteger(position) || position < 0 || evidenceIds.some((value) => !ids.has(value))) fail('JSON_REQUIRED', 422);
    return { id: typeof item.id === 'string' ? item.id : undefined, sectionType, evidenceIds, position };
  });
  return { evidence, sections };
}

export async function saveResumeDraft(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_draft', 60);
  const requestKey = key(request);
  const body = await journeyJson(request, 512_000);
  const input = validateDraft(body);
  const expected = expectedVersion(request);
  const replay = await replayJob(session.userId, `draft:${projectId}`, requestKey, { expected, input });
  if (replay.replay) return replay.replay;
  await ownedProject(session.userId, projectId);
  const at = now();
  const updated = await db().prepare(`UPDATE resume_projects_v2 SET version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?
    AND status NOT IN ('deletion_requested','deleted') AND delete_at>?`).bind(at, projectId, session.userId, expected, at).run();
  if (Number(updated.meta?.changes || 0) !== 1) fail('VERSION_CONFLICT', 409);
  await db().prepare('DELETE FROM resume_suggestions_v2 WHERE project_id=? AND user_id=?').bind(projectId, session.userId).run();
  await db().prepare('DELETE FROM resume_sections_v2 WHERE project_id=? AND user_id=?').bind(projectId, session.userId).run();
  await db().prepare('DELETE FROM resume_evidence_items WHERE project_id=? AND user_id=?').bind(projectId, session.userId).run();
  for (const item of input.evidence) {
    await db().prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(item.id, projectId, session.userId, item.evidenceType, item.factText, item.sourceType, item.userAsserted ? 1 : 0, item.confirmed ? 1 : 0, at).run();
  }
  for (const item of input.sections) {
    await db().prepare(`INSERT INTO resume_sections_v2
      (id,project_id,user_id,section_type,content_json,position,version,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)`)
      .bind(item.id || id('resume_section'), projectId, session.userId, item.sectionType, JSON.stringify(item.evidenceIds), item.position, at, at).run();
    for (const evidenceId of item.evidenceIds) {
      const evidence = input.evidence.find((candidate) => candidate.id === evidenceId);
      if (!evidence) continue;
      await db().prepare(`INSERT INTO resume_suggestions_v2
        (id,project_id,user_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at)
        VALUES (?,?,?,?,?,'pending',1,?,?)`).bind(id('resume_suggestion'), projectId, session.userId, evidence.factText, JSON.stringify([evidenceId]), at, at).run();
    }
  }
  const response = { id: projectId, projectId, version: expected + 1, evidenceCount: input.evidence.length, sectionCount: input.sections.length, updatedAt: at };
  await saveJob(projectId, session.userId, requestKey, replay.hash, response);
  return response;
}

export async function patchResumeSuggestion(request: Request, suggestionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_suggestion', 60);
  const body = await journeyJson(request) as { decision?: unknown };
  const decision = String(body.decision || '');
  if (!['accepted', 'rejected'].includes(decision)) fail('JSON_REQUIRED', 422);
  const expected = expectedVersion(request);
  const row = await db().prepare(`SELECT * FROM resume_suggestions_v2 WHERE id=? AND user_id=? LIMIT 1`).bind(suggestionId, session.userId).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  await ownedProject(session.userId, String(row.project_id));
  const evidenceIds = parseArray(row.evidence_ids_json).filter((value): value is string => typeof value === 'string');
  assertAcceptedSuggestion(decision, evidenceIds);
  if (decision === 'accepted') {
    for (const evidenceId of evidenceIds) {
      const evidence = await db().prepare('SELECT id FROM resume_evidence_items WHERE id=? AND project_id=? AND user_id=? LIMIT 1').bind(evidenceId, row.project_id, session.userId).first<Row>();
      if (!evidence) fail('INVALID_STATE_TRANSITION', 422);
    }
  }
  const at = now();
  const result = await db().prepare('UPDATE resume_suggestions_v2 SET decision=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?')
    .bind(decision, at, suggestionId, session.userId, expected).run();
  if (Number(result.meta?.changes || 0) !== 1) fail('VERSION_CONFLICT', 409);
  return { suggestion: { id: suggestionId, decision, evidenceIds, version: expected + 1, updatedAt: at } };
}

export async function createResumeVersion(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_version', 30);
  const requestKey = key(request);
  const body = await journeyJson(request);
  const replay = await replayJob(session.userId, `version:${projectId}`, requestKey, body);
  if (replay.replay) return replay.replay;
  const project = await ownedProject(session.userId, projectId);
  const evidence = await db().prepare('SELECT id,user_asserted,confirmed,fact_text,evidence_type,source_type FROM resume_evidence_items WHERE project_id=? AND user_id=? ORDER BY created_at,id').bind(projectId, session.userId).all<Row>();
  assertVersionEvidence(evidence.results.map((row) => ({ id: String(row.id), userAsserted: Boolean(row.user_asserted), confirmed: Boolean(row.confirmed) })));
  const accepted = await db().prepare("SELECT id,suggestion_text,evidence_ids_json FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? AND decision='accepted' ORDER BY created_at,id").bind(projectId, session.userId).all<Row>();
  for (const suggestion of accepted.results) {
    const ids = parseArray(suggestion.evidence_ids_json).filter((value): value is string => typeof value === 'string');
    assertAcceptedSuggestion('accepted', ids);
    for (const evidenceId of ids) if (!evidence.results.some((item) => item.id === evidenceId)) fail('INVALID_STATE_TRANSITION', 422);
  }
  const sections = await db().prepare('SELECT section_type,content_json,position FROM resume_sections_v2 WHERE project_id=? AND user_id=? ORDER BY position,id').bind(projectId, session.userId).all<Row>();
  if (!evidence.results.length || !sections.results.length) fail('INVALID_STATE_TRANSITION', 422);
  const prior = await db().prepare('SELECT MAX(version) AS version FROM resume_versions_v2 WHERE project_id=? AND user_id=?').bind(projectId, session.userId).first<Row>();
  const versionNumber = Number(prior?.version || 0) + 1;
  const versionId = id('resume_version');
  const document = { projectId, title: project.title, evidence: evidence.results.map(evidenceDto), sections: sections.results.map(sectionDto), acceptedSuggestions: accepted.results.map((row) => ({ id: row.id, suggestionText: row.suggestion_text, evidenceIds: parseArray(row.evidence_ids_json) })) };
  const at = now();
  const ledgerId = id('journey_usage');
  const statements = [
    db().prepare('INSERT INTO resume_versions_v2 (id,project_id,user_id,document_json,version,created_at) VALUES (?,?,?,?,?,?)').bind(versionId, projectId, session.userId, JSON.stringify(document), versionNumber, at),
    db().prepare(`INSERT INTO journey_usage_ledger (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
      VALUES (?,?,'resume_builder_v2','version',?,?,?,1,'completed',?)`).bind(ledgerId, session.userId, versionId, requestKey, replay.hash, at),
  ];
  if (db().batch) await db().batch!(statements); else for (const statement of statements) await statement.run();
  const response = { id: versionId, version: { id: versionId, projectId, version: versionNumber, createdAt: at }, lineage: { evidenceIds: evidence.results.map((row) => row.id), suggestionIds: accepted.results.map((row) => row.id) } };
  await saveJob(projectId, session.userId, requestKey, replay.hash, response);
  return response;
}

export async function deleteResumeProject(request: Request, projectId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_delete', 20);
  await journeyJson(request);
  await ownedProject(session.userId, projectId);
  const at = now();
  await db().prepare("UPDATE resume_exports_v2 SET revoked_at=?,status='revoked' WHERE project_id=? AND user_id=? AND revoked_at IS NULL").bind(at, projectId, session.userId).run();
  await db().prepare("UPDATE resume_projects_v2 SET status='deletion_requested',delete_at=?,updated_at=? WHERE id=? AND user_id=?").bind(at, at, projectId, session.userId).run();
  return { deleted: true };
}

function documentText(document: Row): string {
  const evidence = Array.isArray(document.evidence) ? document.evidence as Row[] : [];
  const sections = Array.isArray(document.sections) ? document.sections as Row[] : [];
  const byId = new Map(evidence.map((item) => [String(item.id), String(item.factText || '')]));
  return sections.map((section) => {
    const heading = String(section.sectionType || 'Section').replaceAll('_', ' ').toUpperCase();
    const lines = Array.isArray(section.evidenceIds) ? section.evidenceIds.map((value) => byId.get(String(value))).filter(Boolean) : [];
    return `${heading}\n${lines.map((line) => `• ${line}`).join('\n')}`;
  }).join('\n\n');
}

export async function createResumeExport(request: Request, versionId: string): Promise<Row> {
  requireFlag();
  const session = await requireJourneyAccess(request, 'RESUME_BUILDER_V2_ENABLED');
  await rateLimit(session.userId, 'resume_v2_export', 20);
  const requestKey = key(request);
  const body = await journeyJson(request) as { template?: unknown };
  const template = String(body.template || 'modern');
  if (!['modern', 'classic', 'minimal'].includes(template)) fail('JSON_REQUIRED', 422);
  const version = await db().prepare(`SELECT v.*,p.title,p.status AS project_status,p.delete_at FROM resume_versions_v2 v
    JOIN resume_projects_v2 p ON p.id=v.project_id AND p.user_id=v.user_id
    WHERE v.id=? AND v.user_id=? AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>? LIMIT 1`)
    .bind(versionId, session.userId, now()).first<Row>();
  if (!version) fail('RESOURCE_NOT_FOUND', 404);
  const replay = await replayJob(session.userId, `export:${versionId}`, requestKey, { template });
  if (replay.replay) return replay.replay;
  const document = JSON.parse(String(version.document_json)) as Row;
  const bytes = await buildPdf(documentText(document), template as 'modern' | 'classic' | 'minimal');
  const exportId = id('journey_resume_export');
  const token = `${id('download')}.${crypto.randomUUID().replaceAll('-', '')}`;
  const tokenHash = await sha256(token);
  const deadlines = resumeRetention();
  const objectKey = `journey-r2/resume-builder-v2/${session.userId}/${exportId}.pdf`;
  try {
    await bucket().put(objectKey, bytes, { httpMetadata: { contentType: 'application/pdf' }, customMetadata: { module: 'resume_builder_v2', versionId } });
    const at = now();
    const statements = [
      db().prepare(`INSERT INTO resume_exports_v2
        (id,project_id,version_id,user_id,r2_key,status,download_token_hash,download_expires_at,object_delete_at,revoked_at,created_at,updated_at)
        VALUES (?,?,?,?,?,'ready',?,?,?,NULL,?,?)`).bind(exportId, version.project_id, versionId, session.userId, objectKey, tokenHash, deadlines.downloadExpiresAt, deadlines.exportDeleteAt, at, at),
      db().prepare(`INSERT INTO journey_usage_ledger (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
        VALUES (?,?,'resume_builder_v2','pdf_export',?,?,?,1,'completed',?)`).bind(id('journey_usage'), session.userId, exportId, requestKey, replay.hash, at),
    ];
    if (db().batch) await db().batch!(statements); else for (const statement of statements) await statement.run();
    const response = { id: exportId, export: { id: exportId, projectId: version.project_id, versionId, status: 'ready', objectDeleteAt: deadlines.exportDeleteAt, downloadExpiresAt: deadlines.downloadExpiresAt, downloadUrl: `/v1/resume-exports/${exportId}/download?token=${encodeURIComponent(token)}` }, lineage: { projectId: version.project_id, versionId, exportId } };
    await saveJob(String(version.project_id), session.userId, requestKey, replay.hash, response);
    return response;
  } catch (error) {
    await bucket().delete(objectKey).catch(() => undefined);
    throw error;
  }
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
