import { env } from './env';
import { Dimension, score, type ScoringResult } from '@/lib/questions';
import { generateId } from './crypto';

export const CLAIM_ANONYMOUS_ASSESSMENTS_SQL =
  'UPDATE assessments SET user_id = ?, updated_at = ? WHERE session_id = ? AND user_id IS NULL';

export async function claimAnonymousAssessments(sessionId: string, userId: string): Promise<number> {
  const result = await env().DB.prepare(CLAIM_ANONYMOUS_ASSESSMENTS_SQL)
    .bind(userId, new Date().toISOString(), sessionId)
    .run();
  return Number(result.meta?.changes || 0);
}

export interface AssessmentDraft {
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

export async function createDraft(sessionId: string, answers: Record<number, number>): Promise<AssessmentDraft> {
  const id = generateId('draft');
  const now = new Date().toISOString();
  await env().DB.prepare(
    'INSERT INTO assessment_drafts (id, session_id, answers, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(id, sessionId, serializeAnswers(answers), now, now)
    .run();
  return { id, sessionId, answers, updatedAt: now };
}

export async function getDraft(id: string, sessionId: string): Promise<AssessmentDraft | null> {
  const row = await env().DB.prepare('SELECT * FROM assessment_drafts WHERE id = ? AND session_id = ?')
    .bind(id, sessionId)
    .first();
  if (!row) return null;
  return {
    id: row.id as string,
    sessionId: row.session_id as string,
    answers: deserializeAnswers(row.answers as string),
    updatedAt: row.updated_at as string,
  };
}

export async function updateDraft(id: string, sessionId: string, answers: Record<number, number>): Promise<AssessmentDraft> {
  const now = new Date().toISOString();
  const existing = await env().DB.prepare('SELECT id FROM assessment_drafts WHERE id = ? AND session_id = ?')
    .bind(id, sessionId)
    .first();
  if (!existing) throw new Error('Draft not found');
  await env().DB.prepare('UPDATE assessment_drafts SET answers = ?, updated_at = ? WHERE id = ?')
    .bind(serializeAnswers(answers), now, id)
    .run();
  return { id, sessionId, answers, updatedAt: now };
}

export async function createAssessment(
  sessionId: string,
  userId: string | null,
  answers: Record<number, number>,
  draftId?: string,
): Promise<AssessmentResult> {
  const id = generateId('ast');
  const now = new Date().toISOString();
  const scored = score(answers);
  const totals = scored.totals;
  const strongest = scored.strongest;
  const matches = scored.matches;
  if (draftId) {
    await env().DB.prepare('DELETE FROM assessment_drafts WHERE id = ? AND session_id = ?').bind(draftId, sessionId).run();
  }
  await env().DB.prepare(
    `INSERT INTO assessments (id, session_id, user_id, answers, totals, strongest, matches, result_json, algorithm_version, data_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      sessionId,
      userId,
      serializeAnswers(answers),
      JSON.stringify(totals),
      strongest,
      JSON.stringify(matches),
      JSON.stringify(scored),
      scored.algorithmVersion,
      scored.dataVersion,
      now,
      now,
    )
    .run();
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
  const row = await env().DB.prepare('SELECT * FROM assessments WHERE id = ? AND session_id = ?').bind(id, sessionId).first();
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

export async function assessmentBelongsToUser(id: string, userId: string): Promise<boolean> {
  const row = await env().DB.prepare('SELECT id FROM assessments WHERE id = ? AND user_id = ?').bind(id, userId).first();
  return !!row;
}

export async function assessmentBelongsToSession(id: string, sessionId: string): Promise<boolean> {
  const row = await env().DB.prepare('SELECT id FROM assessments WHERE id = ? AND session_id = ?').bind(id, sessionId).first();
  return !!row;
}

export async function hasEntitlementForAssessment(assessmentId: string, sessionId: string): Promise<boolean> {
  const row = await env().DB.prepare(
    `SELECT 1 FROM orders WHERE assessment_id = ? AND session_id = ? AND entitlement = 'active' AND status IN ('paid', 'fulfilled') LIMIT 1`,
  )
    .bind(assessmentId, sessionId)
    .first();
  return !!row;
}

export async function hasEntitlementForAssessmentByUser(assessmentId: string, userId: string): Promise<boolean> {
  const row = await env().DB.prepare(
    `SELECT 1 FROM orders WHERE assessment_id = ? AND user_id = ? AND entitlement = 'active' AND status IN ('paid', 'fulfilled') LIMIT 1`,
  )
    .bind(assessmentId, userId)
    .first();
  return !!row;
}
