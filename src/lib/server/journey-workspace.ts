import { PDFDocument, StandardFonts } from 'pdf-lib';
import { JourneyError, retentionDeadlines, type JourneyFlag } from '@/lib/journey-contract';
import { generateId, generateToken, sha256 } from './crypto';
import { env } from './env';
import { journeyJson, requireJourneyAccess, type JourneyDb } from './journey';
import type { Session } from './session';
import { orphanLinks } from './journey-negotiation';

type Row = Record<string, unknown>;
type Actor = Session & { userId: string; planDays: 30 | 90 };
const db = () => env().DB as JourneyDb;
const now = () => new Date().toISOString();
const fail = (code: ConstructorParameters<typeof JourneyError>[0], status: number): never => { throw new JourneyError(code, status); };
const text = (value: unknown, name: string, max: number, required = true): string => {
  if (typeof value !== 'string') return required ? fail('INVALID_INPUT', 422) : '';
  const result = value.trim();
  if ((required && !result) || result.length > max) fail('INVALID_INPUT', 422);
  return result;
};
const integer = (value: unknown, name: string): number => {
  if (!Number.isSafeInteger(value)) fail('INVALID_INPUT', 422);
  return value as number;
};
const exact = (body: Row, allowed: string[]): void => {
  if (Object.keys(body).some((key) => !allowed.includes(key))) fail('INVALID_INPUT', 422);
};
const json = (value: unknown): string => JSON.stringify(value);
const parse = <T>(value: unknown, fallback: T): T => { try { return JSON.parse(String(value)) as T; } catch { return fallback; } };

async function actor(request: Request, flag: JourneyFlag): Promise<Actor> { return requireJourneyAccess(request, flag); }
async function mutationBody(request: Request, who: Actor, max = 65_536): Promise<Row> { return journeyJson(request, max, who.csrfToken); }
async function hashInput(body: Row): Promise<string> {
  const sorted = Object.fromEntries(Object.keys(body).sort().map((key) => [key, body[key]]));
  return sha256(JSON.stringify(sorted));
}
async function idempotent<T extends Row>(request: Request, who: Actor, scope: string, body: Row, operation: () => Promise<T>): Promise<T & { replayed?: boolean }> {
  const key = request.headers.get('idempotency-key')?.trim() || fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  const inputHash = await hashInput(body);
  const existing = await db().prepare('SELECT request_hash,response_json FROM journey_idempotency_keys WHERE user_id=? AND scope=? AND idempotency_key=?')
    .bind(who.userId, scope, key).first<Row>();
  if (existing) {
    if (existing.request_hash !== inputHash) fail('IDEMPOTENCY_CONFLICT', 409);
    if (!existing.response_json) fail('IDEMPOTENCY_CONFLICT', 409);
    return { ...parse<T>(existing.response_json, {} as T), replayed: true };
  }
  const stamp = now();
  await db().prepare('INSERT INTO journey_idempotency_keys(user_id,scope,idempotency_key,request_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,202,NULL,?,?)')
    .bind(who.userId, scope, key, inputHash, stamp, stamp).run();
  try {
    const response = await operation();
    await db().prepare('UPDATE journey_idempotency_keys SET status=200,response_json=?,updated_at=? WHERE user_id=? AND scope=? AND idempotency_key=? AND request_hash=?')
      .bind(json(response), now(), who.userId, scope, key, inputHash).run();
    return response;
  } catch (error) {
    await db().prepare('DELETE FROM journey_idempotency_keys WHERE user_id=? AND scope=? AND idempotency_key=? AND response_json IS NULL')
      .bind(who.userId, scope, key).run();
    throw error;
  }
}
async function owner(table: string, idColumn: string, id: string, userId: string): Promise<Row> {
  const row = await db().prepare(`SELECT * FROM ${table} WHERE ${idColumn}=? AND user_id=?`).bind(id, userId).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  const record = row as Row;
  if (record.status === 'deleted') fail('RESOURCE_DELETED', 410);
  return record;
}
async function optionalTarget(targetId: unknown, userId: string): Promise<string | null> {
  if (targetId === undefined || targetId === null || targetId === '') return null;
  const id = text(targetId, 'targetId', 120);
  const row = await db().prepare('SELECT target_id FROM journey_targets WHERE target_id=? AND user_id=? AND delete_at>?').bind(id, userId, now()).first();
  if (!row) fail('RESOURCE_NOT_FOUND', 404);
  return id;
}

export async function listTargets(request: Request): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED');
  const rows = await db().prepare('SELECT target_id,target_type,career_entry_id,role_title,company_name,jd_text,version,updated_at,delete_at FROM journey_targets WHERE user_id=? AND delete_at>? ORDER BY updated_at DESC').bind(who.userId, now()).all<Row>();
  return { targets: rows.results };
}
export async function createTarget(request: Request): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED');
  const body = await mutationBody(request, who, 35_000); exact(body, ['targetType','careerEntryId','roleTitle','companyName','jdText']);
  const targetType = body.targetType === 'career' || body.targetType === 'job' ? body.targetType : fail('INVALID_INPUT', 422);
  const roleTitle = text(body.roleTitle, 'roleTitle', 160); const company = text(body.companyName ?? '', 'companyName', 160, false) || null;
  const jd = text(body.jdText ?? '', 'jdText', 30_000, false) || null; const career = text(body.careerEntryId ?? '', 'careerEntryId', 120, false) || null;
  return idempotent(request, who, 'target:create', body, async () => {
    const id = generateId('jt'); const stamp = now(); const deadline = retentionDeadlines(new Date(stamp)).privateDeleteAt;
    await db().prepare('INSERT INTO journey_targets(target_id,user_id,target_type,career_entry_id,role_title,company_name,jd_text,version,created_at,updated_at,delete_at) VALUES(?,?,?,?,?,?,?,1,?,?,?)')
      .bind(id, who.userId, targetType, career, roleTitle, company, jd, stamp, stamp, deadline).run();
    return { target: { target_id: id, target_type: targetType, role_title: roleTitle, company_name: company, jd_text: jd, version: 1, updated_at: stamp } };
  });
}
export async function deleteTarget(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['version']);
  const version = integer(body.version, 'version'); await owner('journey_targets', 'target_id', id, who.userId);
  return idempotent(request, who, `target:delete:${id}`, body, async () => {
    const stamp = now(); const result = await db().prepare('UPDATE journey_targets SET delete_at=?,updated_at=?,version=version+1,jd_text=NULL WHERE target_id=? AND user_id=? AND version=? AND delete_at>?')
      .bind(stamp, stamp, id, who.userId, version, stamp).run();
    if (!result.meta?.changes) fail('VERSION_CONFLICT', 409);
    return { deleted: true, id };
  });
}

export async function listPractices(request: Request): Promise<Row> {
  const who = await actor(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED');
  const rows = await db().prepare(`SELECT p.id,p.catalog_item_id,p.catalog_item_version,p.target_id,p.status,p.version,p.updated_at,p.delete_at,
    e.title AS item_title,(SELECT COUNT(*) FROM private_interview_practice_versions v WHERE v.practice_id=p.id) AS saved_versions
    FROM private_interview_practices p LEFT JOIN interview_catalog_entries e ON e.id=p.catalog_item_id
    WHERE p.user_id=? AND p.status!='deleted' AND p.delete_at>? ORDER BY p.updated_at DESC`).bind(who.userId, now()).all<Row>();
  return { practices: rows.results };
}
export async function createPractice(request: Request): Promise<Row> {
  const who = await actor(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED'); const body = await mutationBody(request, who); exact(body, ['itemId','targetId']);
  const itemId = text(body.itemId, 'itemId', 120); const targetId = await optionalTarget(body.targetId, who.userId);
  const item = await db().prepare("SELECT id,title,version FROM interview_catalog_entries WHERE id=? AND status='published' AND reviewed_at IS NOT NULL AND published_at IS NOT NULL").bind(itemId).first<Row>();
  if (!item) fail('RESOURCE_NOT_FOUND', 404);
  const catalogItem = item as Row;
  return idempotent(request, who, 'practice:create', body, async () => {
    const id = generateId('practice'); const stamp = now(); const deadline = retentionDeadlines(new Date(stamp)).privateDeleteAt;
    await db().prepare("INSERT INTO private_interview_practices(id,user_id,catalog_item_id,catalog_item_version,target_id,status,version,created_at,updated_at,delete_at) VALUES(?,?,?,?,?,'draft',1,?,?,?)")
      .bind(id, who.userId, itemId, catalogItem.version, targetId, stamp, stamp, deadline).run();
    return { practice: { id, catalog_item_id: itemId, catalog_item_version: catalogItem.version, target_id: targetId, item_title: catalogItem.title, status: 'draft', version: 1, updated_at: stamp } };
  });
}
export async function getPractice(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED'); const practice = await owner('private_interview_practices', 'id', id, who.userId);
  const latest = await db().prepare('SELECT id,answer_text,reflection_text,version,created_at FROM private_interview_practice_versions WHERE practice_id=? AND user_id=? ORDER BY version DESC LIMIT 1').bind(id, who.userId).first<Row>();
  const versions = await db().prepare('SELECT id,version,created_at FROM private_interview_practice_versions WHERE practice_id=? AND user_id=? ORDER BY version DESC').bind(id, who.userId).all<Row>();
  const item = practice.catalog_item_id ? await db().prepare('SELECT id,title,version,status FROM interview_catalog_entries WHERE id=?').bind(practice.catalog_item_id).first<Row>() : null;
  return { practice: { ...practice, item, answer_text: latest?.answer_text || '', reflection_text: latest?.reflection_text || '', saved_version: latest?.version || 0 }, versions: versions.results };
}
export async function savePractice(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED'); const body = await mutationBody(request, who); exact(body, ['answer','reflection','version']);
  const answer = text(body.answer, 'answer', 6000); const reflection = text(body.reflection ?? '', 'reflection', 1000, false); const expected = integer(body.version, 'version');
  await owner('private_interview_practices', 'id', id, who.userId);
  return idempotent(request, who, `practice:save:${id}`, body, async () => {
    const stamp = now(); const deadline = retentionDeadlines(new Date(stamp)).privateDeleteAt;
    const update = await db().prepare("UPDATE private_interview_practices SET status='active',version=version+1,updated_at=?,delete_at=? WHERE id=? AND user_id=? AND version=? AND status!='deleted'")
      .bind(stamp, deadline, id, who.userId, expected).run();
    if (!update.meta?.changes) fail('VERSION_CONFLICT', 409);
    const saved = await db().prepare('SELECT COALESCE(MAX(version),0)+1 AS next_version FROM private_interview_practice_versions WHERE practice_id=?').bind(id).first<Row>();
    const version = Number(saved?.next_version || 1);
    await db().prepare('INSERT INTO private_interview_practice_versions(id,practice_id,user_id,answer_text,reflection_text,version,created_at) VALUES(?,?,?,?,?,?,?)')
      .bind(generateId('pv'), id, who.userId, answer, reflection, version, stamp).run();
    return { practice: { id, answer_text: answer, reflection_text: reflection, version: expected + 1, saved_version: version, updated_at: stamp } };
  });
}
export async function deletePractice(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'PRIVATE_INTERVIEW_PRACTICE_ENABLED'); const body = await mutationBody(request, who); exact(body, ['version']); const version = integer(body.version, 'version');
  await owner('private_interview_practices', 'id', id, who.userId);
  return idempotent(request, who, `practice:delete:${id}`, body, async () => {
    const stamp = now(); const result = await db().prepare("UPDATE private_interview_practices SET status='deleted',version=version+1,updated_at=?,delete_at=? WHERE id=? AND user_id=? AND version=? AND status!='deleted'")
      .bind(stamp, stamp, id, who.userId, version).run();
    if (!result.meta?.changes) fail('VERSION_CONFLICT', 409);
    await orphanLinks(who.userId, 'practice', id, stamp);
    return { deleted: true, id };
  });
}

export async function listResumeProjects(request: Request): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED');
  const rows = await db().prepare(`SELECT p.id,p.title,p.status,p.version,p.updated_at,p.delete_at,p.target_id,
    (SELECT MAX(v.version) FROM resume_versions_v2 v WHERE v.project_id=p.id) AS latest_version
    FROM resume_projects_v2 p WHERE p.user_id=? AND p.status!='deleted' AND p.delete_at>? ORDER BY p.updated_at DESC`).bind(who.userId, now()).all<Row>();
  return { projects: rows.results };
}
export async function legacyEvidenceCandidates(request: Request): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED');
  const rows = await db().prepare(`SELECT s.id,s.proposed_text AS fact_text,s.analysis_id FROM suggestions s
    JOIN analyses a ON a.id=s.analysis_id WHERE a.owner_user_id=? AND s.decision='accepted' AND a.status!='deleted' ORDER BY s.decided_at DESC LIMIT 100`).bind(who.userId).all<Row>();
  return { candidates: rows.results.map((row) => ({ ...row, source_type: 'legacy_confirmed', requires_confirmation: true })) };
}
interface EvidenceInput { factText: string; evidenceType: string; sourceType?: string; userAsserted?: boolean; confirmed: boolean; sourceId?: string }
function evidenceInputs(value: unknown): EvidenceInput[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) fail('INVALID_INPUT', 422);
  return (value as unknown[]).map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('INVALID_INPUT', 422);
    const item = raw as Row; exact(item, ['factText','evidenceType','sourceType','userAsserted','confirmed','sourceId']);
    const confirmed = item.confirmed === true; if (!confirmed) fail('EVIDENCE_REQUIRED', 422);
    return { factText: text(item.factText, 'factText', 4000), evidenceType: text(item.evidenceType, 'evidenceType', 60), sourceType: text(item.sourceType ?? 'user_asserted', 'sourceType', 60), userAsserted: item.userAsserted !== false, confirmed, sourceId: text(item.sourceId ?? '', 'sourceId', 120, false) };
  });
}
export async function createResumeProject(request: Request): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who, 100_000); exact(body, ['title','targetId','evidence']);
  const title = text(body.title, 'title', 160); const targetId = await optionalTarget(body.targetId, who.userId); const evidence = evidenceInputs(body.evidence);
  return idempotent(request, who, 'resume:create', body, async () => {
    const id = generateId('resume2'); const stamp = now(); const deadline = retentionDeadlines(new Date(stamp)).privateDeleteAt;
    const statements = [db().prepare("INSERT INTO resume_projects_v2(id,user_id,target_id,title,status,version,created_at,updated_at,delete_at) VALUES(?,?,?,?,'draft',1,?,?,?)").bind(id, who.userId, targetId, title, stamp, stamp, deadline),
      ...evidence.map((item) => db().prepare('INSERT INTO resume_evidence_items(id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .bind(generateId('re'), id, who.userId, item.evidenceType, item.factText, item.sourceType || 'user_asserted', item.userAsserted ? 1 : 0, 1, stamp))];
    if (db().batch) await db().batch!(statements); else for (const statement of statements) await statement.run();
    return { project: { id, title, target_id: targetId, status: 'draft', version: 1, updated_at: stamp }, evidence_count: evidence.length };
  });
}
export async function getResumeProject(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const project = await owner('resume_projects_v2', 'id', id, who.userId);
  const [evidence, sections, suggestions, versions, exports] = await Promise.all([
    db().prepare('SELECT * FROM resume_evidence_items WHERE project_id=? AND user_id=? ORDER BY created_at').bind(id, who.userId).all<Row>(),
    db().prepare('SELECT * FROM resume_sections_v2 WHERE project_id=? AND user_id=? ORDER BY position').bind(id, who.userId).all<Row>(),
    db().prepare('SELECT * FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? ORDER BY created_at DESC').bind(id, who.userId).all<Row>(),
    db().prepare('SELECT id,version,created_at FROM resume_versions_v2 WHERE project_id=? AND user_id=? ORDER BY version DESC').bind(id, who.userId).all<Row>(),
    db().prepare('SELECT id,version_id,status,download_expires_at,delete_at,created_at FROM resume_exports_v2 WHERE project_id=? AND user_id=? ORDER BY created_at DESC').bind(id, who.userId).all<Row>(),
  ]);
  return { project, evidence: evidence.results, sections: sections.results.map((row) => ({ ...row, content: parse(row.content_json, {}) })), suggestions: suggestions.results.map((row) => ({ ...row, evidence_ids: parse(row.evidence_ids_json, []) })), versions: versions.results, exports: exports.results };
}
export async function addResumeEvidence(request: Request, projectId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['factText','evidenceType','confirmed']);
  await owner('resume_projects_v2', 'id', projectId, who.userId); const [item] = evidenceInputs([{ ...body, sourceType: 'user_asserted', userAsserted: true }]);
  return idempotent(request, who, `resume:evidence:${projectId}`, body, async () => {
    const id = generateId('re'); const stamp = now(); await db().prepare("INSERT INTO resume_evidence_items(id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at) VALUES(?,?,?,?,?,'user_asserted',1,1,?)")
      .bind(id, projectId, who.userId, item.evidenceType, item.factText, stamp).run();
    return { evidence: { id, project_id: projectId, evidence_type: item.evidenceType, fact_text: item.factText, source_type: 'user_asserted', user_asserted: 1, confirmed: 1 } };
  });
}
export async function saveResumeSection(request: Request, projectId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who, 40_000); exact(body, ['sectionType','content','position','version','sectionId']);
  await owner('resume_projects_v2', 'id', projectId, who.userId); const sectionType = text(body.sectionType, 'sectionType', 60);
  if (!body.content || typeof body.content !== 'object' || Array.isArray(body.content) || json(body.content).length > 30_000) fail('INVALID_INPUT', 422);
  const position = integer(body.position, 'position'); const sectionId = text(body.sectionId ?? '', 'sectionId', 120, false);
  return idempotent(request, who, `resume:section:${projectId}:${sectionId || 'new'}`, body, async () => {
    const stamp = now();
    if (sectionId) {
      const version = integer(body.version, 'version'); const result = await db().prepare('UPDATE resume_sections_v2 SET section_type=?,content_json=?,position=?,version=version+1,updated_at=? WHERE id=? AND project_id=? AND user_id=? AND version=?')
        .bind(sectionType, json(body.content), position, stamp, sectionId, projectId, who.userId, version).run();
      if (!result.meta?.changes) fail('VERSION_CONFLICT', 409);
      return { section: { id: sectionId, section_type: sectionType, content: body.content, position, version: version + 1, updated_at: stamp } };
    }
    const id = generateId('rs'); await db().prepare('INSERT INTO resume_sections_v2(id,project_id,user_id,section_type,content_json,position,version,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,?)')
      .bind(id, projectId, who.userId, sectionType, json(body.content), position, stamp, stamp).run();
    return { section: { id, section_type: sectionType, content: body.content, position, version: 1, updated_at: stamp } };
  });
}
export async function createResumeSuggestion(request: Request, projectId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['evidenceIds']); await owner('resume_projects_v2', 'id', projectId, who.userId);
  if (!Array.isArray(body.evidenceIds) || !body.evidenceIds.length || body.evidenceIds.length > 20 || body.evidenceIds.some((id) => typeof id !== 'string')) fail('EVIDENCE_REQUIRED', 422);
  const ids = body.evidenceIds as string[]; const placeholders = ids.map(() => '?').join(',');
  const rows = await db().prepare(`SELECT id,fact_text FROM resume_evidence_items WHERE project_id=? AND user_id=? AND confirmed=1 AND id IN (${placeholders})`).bind(projectId, who.userId, ...ids).all<Row>();
  if (rows.results.length !== new Set(ids).size) fail('EVIDENCE_REQUIRED', 422);
  return idempotent(request, who, `resume:suggest:${projectId}`, body, async () => {
    const id = generateId('rsg'); const stamp = now(); const wording = rows.results.map((row) => `• ${String(row.fact_text).replace(/[\r\n]+/g, ' ')}`).join('\n');
    const hash = await hashInput(body); const statements = [
      db().prepare("INSERT INTO resume_suggestions_v2(id,project_id,user_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at) VALUES(?,?,?,?,?,'pending',1,?,?)").bind(id, projectId, who.userId, wording, json(ids), stamp, stamp),
      db().prepare("INSERT INTO journey_usage_ledger(id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at) VALUES(?,?,'resume','deterministic_suggestion',?,?,?,?,1,'applied',?)").bind(generateId('jul'), who.userId, projectId, request.headers.get('idempotency-key'), hash, stamp),
    ];
    if (db().batch) await db().batch!(statements); else for (const statement of statements) await statement.run();
    return { suggestion: { id, suggestion_text: wording, evidence_ids: ids, decision: 'pending', version: 1 } };
  });
}
export async function decideResumeSuggestion(request: Request, projectId: string, suggestionId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['decision','version','evidenceIds','editedText']);
  await owner('resume_projects_v2', 'id', projectId, who.userId); const decision = body.decision === 'accepted' || body.decision === 'rejected' ? body.decision : fail('INVALID_INPUT', 422);
  const version = integer(body.version, 'version'); let ids: string[] = [];
  if (decision === 'accepted') {
    if (!Array.isArray(body.evidenceIds) || !body.evidenceIds.length || body.evidenceIds.some((id) => typeof id !== 'string')) fail('EVIDENCE_REQUIRED', 422);
    ids = body.evidenceIds as string[]; const placeholders = ids.map(() => '?').join(',');
    const evidence = await db().prepare(`SELECT COUNT(*) AS count FROM resume_evidence_items WHERE project_id=? AND user_id=? AND confirmed=1 AND id IN (${placeholders})`).bind(projectId, who.userId, ...ids).first<Row>();
    if (Number(evidence?.count) !== new Set(ids).size) fail('EVIDENCE_REQUIRED', 422);
  }
  const edited = text(body.editedText ?? '', 'editedText', 6000, false);
  return idempotent(request, who, `resume:decision:${suggestionId}`, body, async () => {
    const stamp = now(); const result = await db().prepare(`UPDATE resume_suggestions_v2 SET decision=?,evidence_ids_json=?,suggestion_text=CASE WHEN ?='' THEN suggestion_text ELSE ? END,version=version+1,updated_at=? WHERE id=? AND project_id=? AND user_id=? AND version=?`)
      .bind(decision, json(ids), edited, edited, stamp, suggestionId, projectId, who.userId, version).run();
    if (!result.meta?.changes) fail('VERSION_CONFLICT', 409);
    return { suggestion: { id: suggestionId, decision, evidence_ids: ids, version: version + 1, suggestion_text: edited || undefined } };
  });
}
export async function createResumeVersion(request: Request, projectId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['projectVersion']);
  const project = await owner('resume_projects_v2', 'id', projectId, who.userId); const expected = integer(body.projectVersion, 'projectVersion');
  if (Number(project.version) !== expected) fail('VERSION_CONFLICT', 409);
  return idempotent(request, who, `resume:version:${projectId}`, body, async () => {
    const [sections, suggestions] = await Promise.all([
      db().prepare('SELECT section_type,content_json,position FROM resume_sections_v2 WHERE project_id=? AND user_id=? ORDER BY position').bind(projectId, who.userId).all<Row>(),
      db().prepare("SELECT suggestion_text,evidence_ids_json FROM resume_suggestions_v2 WHERE project_id=? AND user_id=? AND decision='accepted'").bind(projectId, who.userId).all<Row>(),
    ]);
    const next = await db().prepare('SELECT COALESCE(MAX(version),0)+1 AS value FROM resume_versions_v2 WHERE project_id=?').bind(projectId).first<Row>(); const version = Number(next?.value || 1);
    const id = generateId('rv2'); const stamp = now(); const document = { title: project.title, sections: sections.results.map((row) => ({ type: row.section_type, content: parse(row.content_json, {}), position: row.position })), acceptedSuggestions: suggestions.results.map((row) => ({ text: row.suggestion_text, evidenceIds: parse(row.evidence_ids_json, []) })) };
    await db().prepare('INSERT INTO resume_versions_v2(id,project_id,user_id,document_json,version,created_at) VALUES(?,?,?,?,?,?)').bind(id, projectId, who.userId, json(document), version, stamp).run();
    return { version: { id, project_id: projectId, version, document, created_at: stamp } };
  });
}
export async function createResumeExport(request: Request, projectId: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['versionId']); await owner('resume_projects_v2', 'id', projectId, who.userId);
  const versionId = text(body.versionId, 'versionId', 120); const version = await db().prepare('SELECT * FROM resume_versions_v2 WHERE id=? AND project_id=? AND user_id=?').bind(versionId, projectId, who.userId).first<Row>();
  if (!version) fail('RESOURCE_NOT_FOUND', 404); const bucket = env().RESUME_BUCKET; if (!bucket?.put) fail('EXPORT_UNAVAILABLE', 503);
  const resumeVersion = version as Row;
  return idempotent(request, who, `resume:export:${projectId}`, body, async () => {
    const document = parse<{ title?: string; sections?: Array<{ type?: string; content?: unknown }>; acceptedSuggestions?: Array<{ text?: string }> }>(resumeVersion.document_json, {});
    const pdf = await PDFDocument.create(); const page = pdf.addPage([612, 792]); const font = await pdf.embedFont(StandardFonts.Helvetica); let y = 750;
    const lines = [String(document.title || 'Resume'), ...(document.sections || []).flatMap((section) => [String(section.type || ''), json(section.content)]), ...(document.acceptedSuggestions || []).map((item) => String(item.text || ''))];
    for (const source of lines) for (const line of source.replace(/[^\x20-\x7E]/g, ' ').match(/.{1,82}(?:\s|$)/g) || ['']) { if (y < 42) break; page.drawText(line.trim(), { x: 42, y, size: y === 750 ? 18 : 10, font }); y -= y === 750 ? 28 : 14; }
    const bytes = await pdf.save(); const id = generateId('rx2'); const handle = generateToken(24); const stamp = now(); const deadlines = retentionDeadlines(new Date(stamp)); const key = `journey/resume-v2/${who.userId}/${projectId}/${id}.pdf`;
    await bucket.put(key, bytes, { httpMetadata: { contentType: 'application/pdf', contentDisposition: 'attachment; filename="resume.pdf"' } });
    await db().prepare("INSERT INTO resume_exports_v2(id,project_id,version_id,user_id,r2_key,download_handle,status,download_expires_at,delete_at,created_at) VALUES(?,?,?,?,?,?,'ready',?,?,?)")
      .bind(id, projectId, versionId, who.userId, key, handle, deadlines.downloadExpiresAt, deadlines.exportDeleteAt, stamp).run();
    return { export: { id, version_id: versionId, status: 'ready', download_url: `/v1/resume-exports/${handle}/download`, download_expires_at: deadlines.downloadExpiresAt, delete_at: deadlines.exportDeleteAt } };
  });
}
export async function downloadResumeExport(request: Request, handle: string): Promise<Response> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const row = await db().prepare('SELECT * FROM resume_exports_v2 WHERE download_handle=? AND user_id=?').bind(handle, who.userId).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404); const exportRow = row as Row;
  if (exportRow.status !== 'ready' || String(exportRow.download_expires_at) <= now() || String(exportRow.delete_at) <= now()) fail('EXPORT_UNAVAILABLE', 410);
  const object = await env().RESUME_BUCKET?.get?.(exportRow.r2_key); if (!object?.body) fail('EXPORT_UNAVAILABLE', 410);
  return new Response(object.body, { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="resume.pdf"', 'X-Robots-Tag': 'noindex, nofollow' } });
}
export async function deleteResumeProject(request: Request, id: string): Promise<Row> {
  const who = await actor(request, 'RESUME_BUILDER_V2_ENABLED'); const body = await mutationBody(request, who); exact(body, ['version']); const version = integer(body.version, 'version'); await owner('resume_projects_v2', 'id', id, who.userId);
  return idempotent(request, who, `resume:delete:${id}`, body, async () => {
    const stamp = now(); const result = await db().prepare("UPDATE resume_projects_v2 SET status='deleted',version=version+1,updated_at=?,delete_at=? WHERE id=? AND user_id=? AND version=? AND status!='deleted'").bind(stamp, stamp, id, who.userId, version).run();
    if (!result.meta?.changes) fail('VERSION_CONFLICT', 409); await db().prepare("UPDATE resume_exports_v2 SET status='revoked',delete_at=? WHERE project_id=? AND user_id=?").bind(stamp, id, who.userId).run();
    await orphanLinks(who.userId, 'resume', id, stamp);
    return { deleted: true, id };
  });
}
