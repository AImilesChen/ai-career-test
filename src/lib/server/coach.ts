import { env } from './env';
import { generateId } from './crypto';

export type CoachIntent = 'career_transition' | 'skill_development' | 'career_exploration' | 'interview_preparation' | 'action_planning';
const unsafe = /(ignore (all |the )?(previous|prior)|system prompt|jailbreak|password|secret|suicid|diagnos|salary negotiation|@[a-z0-9.-]+\.[a-z]{2,}|\b\+?\d[\d ()-]{7,}\d\b)/i;
export function classifyCoachIntent(text: string): CoachIntent | null {
  if (!text.trim() || text.length > 2000 || unsafe.test(text)) return null;
  const mappings: Array<[CoachIntent, RegExp]> = [
    ['career_transition', /career (change|transition|switch)|transferable/i],
    ['skill_development', /skill|learn|training|course/i],
    ['career_exploration', /career (fit|path|option|explor)|role.*fit/i],
    ['interview_preparation', /interview|tell me about yourself/i],
    ['action_planning', /action plan|next step|30.?60.?90|start/i],
  ];
  return mappings.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
const answers: Record<CoachIntent, string> = {
  career_transition: 'Start by listing transferable strengths, then compare two adjacent roles and test one low-risk project before changing direction.',
  skill_development: 'Choose one role-relevant skill, define a small proof-of-work project, and review progress against a weekly milestone.',
  career_exploration: 'Compare your top career paths by daily tasks, work environment, and entry requirements, then validate assumptions with public role information.',
  interview_preparation: 'Prepare concise examples using situation, action, and result. Connect each example to the role while keeping claims specific and truthful.',
  action_planning: 'Pick one outcome for the next 30 days, break it into weekly actions, and schedule a review point before expanding the plan.',
};
export function localCoachAnswer(intent: CoachIntent): string { return answers[intent]; }
export function providerSafeCoachPayload(intent: CoachIntent, dimensionBuckets: string[], topCareerIds: string[]) {
  return { intent_code: intent, dimension_buckets: dimensionBuckets.slice(0, 8), top_career_ids: topCareerIds.slice(0, 5) };
}

type Db = ReturnType<typeof env>['DB'];
export async function getCoachState(userId: string, assessmentId: string, db: Db = env().DB) {
  const access = await db.prepare(`SELECT 1 ok FROM orders WHERE user_id = ? AND assessment_id = ? AND plan = 'report' AND status = 'fulfilled' AND entitlement = 'active' LIMIT 1`).bind(userId, assessmentId).first();
  if (!access) return { access: 'locked' as const, quota: { used: 0, reserved: 0, limit: 5 }, questions: [] };
  const ledger = await db.prepare(`SELECT used_count, reserved_count, status FROM coach_ledgers WHERE assessment_id = ? AND user_id = ?`).bind(assessmentId, userId).first();
  const questions = await db.prepare(`SELECT id, intent_code, status, answer, created_at, answered_at FROM coach_questions WHERE assessment_id = ? AND user_id = ? AND expires_at > ? ORDER BY created_at DESC`).bind(assessmentId, userId, new Date().toISOString()).all();
  return { access: 'active' as const, quota: { used: Number(ledger?.used_count || 0), reserved: Number(ledger?.reserved_count || 0), limit: 5 }, questions: questions.results || [] };
}
export async function submitCoachQuestion(input: { userId: string; assessmentId: string; text: string; idempotencyKey: string }, db: Db = env().DB) {
  const intent = classifyCoachIntent(input.text);
  if (!intent) return { ok: false as const, code: 'UNSAFE_PROVIDER_PAYLOAD' as const };
  const access = await db.prepare(`SELECT id FROM orders WHERE user_id = ? AND assessment_id = ? AND plan = 'report' AND status = 'fulfilled' AND entitlement = 'active' LIMIT 1`).bind(input.userId, input.assessmentId).first();
  if (!access) return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
  const hashData = new TextEncoder().encode(input.text.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', hashData);
  const questionHash = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
  const existing = await db.prepare('SELECT id, status, answer FROM coach_questions WHERE assessment_id = ? AND idempotency_key = ? AND question_hash = ?').bind(input.assessmentId, input.idempotencyKey, questionHash).first();
  if (existing) return { ok: true as const, question: existing, duplicate: true };
  const now = new Date(); const expires = new Date(now.getTime() + 30 * 864e5).toISOString();
  await db.prepare(`INSERT OR IGNORE INTO coach_ledgers (assessment_id,user_id,used_count,reserved_count,status,updated_at) VALUES (?,?,0,0,'active',?)`).bind(input.assessmentId, input.userId, now.toISOString()).run();
  const reserve = await db.prepare(`UPDATE coach_ledgers SET reserved_count = reserved_count + 1, updated_at = ? WHERE assessment_id = ? AND user_id = ? AND status = 'active' AND used_count + reserved_count < 5`).bind(now.toISOString(), input.assessmentId, input.userId).run();
  if (!Number(reserve.meta?.changes || 0)) return { ok: false as const, code: 'COACH_QUOTA_EXHAUSTED' as const };
  const id = generateId('coach');
  try {
    await db.prepare(`INSERT INTO coach_questions (id,assessment_id,user_id,order_id,idempotency_key,question_hash,intent_code,status,answer,created_at,updated_at,answered_at,expires_at) VALUES (?,?,?,?,?,?,?,'processing',?,?,?,NULL,?)`).bind(id,input.assessmentId,input.userId,access.id,input.idempotencyKey,questionHash,intent,null,now.toISOString(),now.toISOString(),expires).run();
    const answer = localCoachAnswer(intent);
    await db.prepare(`UPDATE coach_ledgers SET used_count = used_count + 1, reserved_count = reserved_count - 1, updated_at = ? WHERE assessment_id = ? AND user_id = ? AND reserved_count > 0`).bind(now.toISOString(),input.assessmentId,input.userId).run();
    await db.prepare(`UPDATE coach_questions SET status='answered', answer=?, answered_at=?, updated_at=? WHERE id=?`).bind(answer,now.toISOString(),now.toISOString(),id).run();
    return { ok: true as const, question: { id, status: 'answered', intent_code: intent, answer }, duplicate: false };
  } catch (error) {
    await db.prepare(`UPDATE coach_ledgers SET reserved_count = MAX(0,reserved_count-1), updated_at=? WHERE assessment_id=? AND user_id=?`).bind(now.toISOString(),input.assessmentId,input.userId).run();
    throw error;
  }
}
