import { env } from './env';
import { DATA_VERSION as LEGACY_VERSION, score as legacyScore } from '@/lib/legacy-questions';
import { DATA_VERSION, type Dimension, score, type ScoringResult } from '@/lib/questions';
import { generateId } from './crypto';

export const CLAIM_ANONYMOUS_ASSESSMENTS_SQL =
  'UPDATE assessments SET user_id = ?, updated_at = ? WHERE session_id = ? AND user_id IS NULL';

export async function claimAnonymousAssessments(sessionId: string, userId: string): Promise<number> {
  const result = await env().DB.prepare(CLAIM_ANONYMOUS_ASSESSMENTS_SQL)
    .bind(userId, new Date().toISOString(), sessionId)
    .run();
  return Number(result.meta?.changes || 0);
}

// Clients open before the upgrade sent no version. Keep these on the old scorer.
export function bankVersion(requested: unknown) {
  if (requested === undefined || requested === LEGACY_VERSION) return LEGACY_VERSION;
  return requested === DATA_VERSION ? DATA_VERSION : null;
}

export function draftVersion(id: string) {
  return id.startsWith('draft_v3_') ? DATA_VERSION : LEGACY_VERSION;
}

export class DraftNotFound extends Error {}

export interface AssessmentDraft {
  dataVersion: string;
  id: string;
  sessionId: string;
  answers: Record<number, number>;
  updatedAt: string;
}

export interface AssessmentResult {
  id: string;
  sessionId: string;
  userId: string | null;
  answers: Record<number, number>;
  totals: Record<Dimension, number>;
  strongest: Dimension;
  matches: string[];
  scoring: ScoringResult;
  algorithmVersion: string;
  dataVersion: string;
  createdAt: string;
}

export function serializeAnswers(answers: Record<number | string, number>): string {
  return JSON.stringify(answers);
}

export function deserializeAnswers(input: string): Record<number, number> {
  try {
    const parsed = JSON.parse(input) as Record<number | string, number>;
    return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [Number(k), v]));
  } catch {
    return {};
  }
}

export async function createDraft(sessionId: string, answers: Record<number, number>, version: string = LEGACY_VERSION): Promise<AssessmentDraft> {
  if (!bankVersion(version)) throw new Error('Unknown question bank');
  const id = generateId(version === DATA_VERSION ? 'draft_v3' : 'draft');
  const now = new Date().toISOString();
  await env().DB.prepare(
    'INSERT INTO assessment_drafts (id, session_id, answers, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(id, sessionId, serializeAnswers(answers), now, now)
    .run();
  return { id, sessionId, answers, dataVersion: version, updatedAt: now };
}

export async function getDraft(id: string, sessionId: string): Promise<AssessmentDraft | null> {
  const row = await env().DB.prepare('SELECT * FROM assessment_drafts WHERE id = ? AND session_id = ?')
    .bind(id, sessionId)
    .first();
  if (!row) return null;
  return {
    id: row.id as string,
    dataVersion: draftVersion(id),
    sessionId: row.session_id as string,
    answers: deserializeAnswers(row.answers as string),
    updatedAt: row.updated_at as string,
  };
}

export async function updateDraft(id: string, sessionId: string, answers: Record<number, number>, version: string = LEGACY_VERSION): Promise<AssessmentDraft> {
  const now = new Date().toISOString();
  if (draftVersion(id) !== version) throw new Error('Assessment version mismatch');
  const result = await env().DB.prepare('UPDATE assessment_drafts SET answers = ?, updated_at = ? WHERE id = ? AND session_id = ?')
    .bind(serializeAnswers(answers), now, id, sessionId)
    .run();
  if (result.meta.changes !== 1) throw new DraftNotFound();
  return { id, sessionId, answers, dataVersion: version, updatedAt: now };
}

export async function createAssessment(
  sessionId: string,
  userId: string | null,
  answers: Record<number, number>,
  draftId?: string,
  version: string = LEGACY_VERSION,
): Promise<AssessmentResult> {
  const id = generateId('ast');
  const now = new Date().toISOString();
  if (!bankVersion(version) || (draftId !== undefined && draftVersion(draftId) !== version)) {
    throw new Error('Assessment version mismatch');
  }
  const scored = version === DATA_VERSION ? score(answers) : legacyScore(answers);
  const totals = scored.totals;
  const strongest = scored.strongest;
  const matches = scored.matches;
  // D1 executes the two statements atomically. Only the original session can
  // consume a draft, and a failed insert must leave its answers intact.
  const db = env().DB;
  const insert = db.prepare(
    `INSERT INTO assessments (id, session_id, user_id, answers, totals, strongest, matches, result_json, algorithm_version, data_version, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE ? IS NULL OR EXISTS(SELECT 1 FROM assessment_drafts WHERE id = ? AND session_id = ?)`,
  ).bind(id, sessionId, userId, serializeAnswers(answers), JSON.stringify(totals), strongest,
    JSON.stringify(matches), JSON.stringify(scored), scored.algorithmVersion, scored.dataVersion,
    now, now, draftId ?? null, draftId ?? null, sessionId);
  if (draftId !== undefined) {
    const [saved] = await db.batch([
      insert,
      db.prepare('DELETE FROM assessment_drafts WHERE id = ? AND session_id = ?').bind(draftId, sessionId),
    ]);
    if (saved.meta.changes !== 1) throw new DraftNotFound();
  } else {
    await insert.run();
  }
  return {
    id,
    sessionId,
    userId,
    answers,
    totals,
    strongest,
    matches,
    scoring: scored,
    algorithmVersion: scored.algorithmVersion,
    dataVersion: scored.dataVersion,
    createdAt: now,
  };
}

export async function getAssessment(id: string, sessionId: string): Promise<AssessmentResult | null> {
  const row = await env().DB.prepare('SELECT * FROM assessments WHERE id = ? AND session_id = ? AND user_id IS NULL').bind(id, sessionId).first();
  return deserializeAssessment(row);
}

export async function getAssessmentForUser(id: string, userId: string): Promise<AssessmentResult | null> {
  const row = await env().DB.prepare('SELECT * FROM assessments WHERE id = ? AND user_id = ?').bind(id, userId).first();
  return deserializeAssessment(row);
}

function deserializeAssessment(row: Record<string, unknown> | null): AssessmentResult | null {
  if (!row) return null;
  const totals = JSON.parse(row.totals as string) as Record<Dimension, number>;
  const strongest = row.strongest as Dimension;
  const matches = JSON.parse(row.matches as string) as string[];
  const algorithmVersion = (row.algorithm_version as string) || 'legacy-v0';
  const dataVersion = (row.data_version as string) || 'legacy-v0';
  const scoring = row.result_json
    ? (JSON.parse(row.result_json as string) as ScoringResult)
    : ({ algorithmVersion, dataVersion, totals, strongest, matches } as unknown as ScoringResult);
  return {
    id: row.id as string,
    sessionId: row.session_id as string,
    userId: row.user_id as string | null,
    answers: deserializeAnswers(row.answers as string),
    totals,
    strongest,
    matches,
    scoring,
    algorithmVersion,
    dataVersion,
    createdAt: row.created_at as string,
  };
}

export async function assessmentBelongsToUser(id: string, userId: string, requireResult = false): Promise<boolean> {
  const resultFilter = requireResult ? " AND strongest <> '' AND matches <> '[]'" : '';
  const row = await env().DB.prepare('SELECT id FROM assessments WHERE id = ? AND user_id = ?' + resultFilter).bind(id, userId).first();
  return !!row;
}

export async function assessmentBelongsToSession(id: string, sessionId: string): Promise<boolean> {
  const row = await env().DB.prepare('SELECT id FROM assessments WHERE id = ? AND session_id = ? AND user_id IS NULL').bind(id, sessionId).first();
  return !!row;
}

// Resolve ownership, payment and the corresponding assessment in the same query.
// Never use an unrelated job simply because it was generated more recently.
export async function ownedReportOrder(assessmentId: string, session: {id:string; userId:string|null}) {
  const owner = session.userId ? 'o.user_id = ? AND a.user_id=o.user_id'
    : 'o.session_id = ? AND a.session_id=o.session_id AND o.user_id IS NULL AND a.user_id IS NULL';
  const row = await env().DB.prepare(`SELECT o.id FROM orders o JOIN assessments a ON o.assessment_id=a.id
    WHERE o.assessment_id=? AND ${owner} AND o.plan IN ('report','resume') AND o.status='fulfilled' AND o.entitlement='active'
    ORDER BY EXISTS(SELECT 1 FROM report_jobs r WHERE r.order_id=o.id AND r.assessment_id=o.assessment_id
      AND r.status='ready' AND r.r2_key IS NOT NULL) DESC, o.fulfilled_at DESC,o.created_at DESC,o.id DESC LIMIT 1`)
    .bind(assessmentId, session.userId || session.id).first();
  return row?.id ? String(row.id) : null;
}
