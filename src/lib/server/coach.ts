import { env } from './env';
import { generateId } from './crypto';
import { resolveReportProviderConfig, type ReportProviderEnvironment } from './report-provider';
import { canonicalCareerId, isProviderSafeDimensionBucket } from './provider-safety';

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
  return {
    intent_code: intent,
    dimension_buckets: dimensionBuckets.filter(isProviderSafeDimensionBucket).slice(0, 4),
    top_career_ids: topCareerIds.flatMap((value) => {
      const id = canonicalCareerId(value);
      return id ? [id] : [];
    }).slice(0, 5),
  };
}

export type CoachProviderPayload = ReturnType<typeof providerSafeCoachPayload>;
export async function generateCoachProviderAnswer(
  payload: CoachProviderPayload,
  environment: ReportProviderEnvironment = env(),
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const { apiKey, apiBase, model } = resolveReportProviderConfig(environment);
  try {
    const response = await fetcher(`${apiBase}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are a concise career exploration coach. Use only the supplied categorical signals. Give 3 practical next steps. Do not infer identity, diagnose, promise outcomes, or claim professional advice.' },
          { role: 'user', content: JSON.stringify(payload) },
        ],
        max_tokens: 450,
        temperature: 0.5,
        thinking: { type: 'disabled' },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`coach_provider_failed_${response.status}`);
    const data = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const answer = data.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('coach_provider_empty');
    return answer.trim().slice(0, 3000);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('coach_provider_')) throw error;
    throw new Error('coach_provider_unavailable');
  }
}

function parsedAssessmentResult(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function coachContextFromAssessment(value: unknown): { topCareer: string | null; otherMatches: string[]; strongestSignal: string | null } {
  const result = parsedAssessmentResult(value);
  const matches = Array.isArray(result.careerMatches) ? result.careerMatches : [];
  const titles = matches.flatMap((item) => {
    const title = item && typeof item === 'object' ? (item as Record<string, unknown>).title : null;
    return typeof title === 'string' && title.trim() ? [title.trim().slice(0, 120)] : [];
  }).filter((title, index, all) => all.indexOf(title) === index).slice(0, 3);
  const strongest = typeof result.strongest === 'string' && ['interests', 'personality', 'values', 'skills'].includes(result.strongest)
    ? result.strongest
    : null;
  return { topCareer: titles[0] ?? null, otherMatches: titles.slice(1), strongestSignal: strongest };
}

function assessmentCoachSignals(value: unknown): { dimensionBuckets: string[]; topCareerIds: string[] } {
  const result = parsedAssessmentResult(value);
  const totals = result.totals && typeof result.totals === 'object' ? result.totals as Record<string, unknown> : {};
  const dimensionBuckets = ['interests', 'personality', 'values', 'skills'].map((name) => {
    const score = Number(totals[name]);
    const bucket = !Number.isFinite(score) ? null : score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low';
    return bucket ? `${name}:${bucket}` : null;
  }).filter((value): value is string => Boolean(value));
  const matches = Array.isArray(result.careerMatches) ? result.careerMatches : [];
  const topCareerIds = matches.slice(0, 5).flatMap((item) => {
    const title = item && typeof item === 'object' ? (item as Record<string, unknown>).title : null;
    const id = canonicalCareerId(title);
    return id ? [id] : [];
  });
  return { dimensionBuckets, topCareerIds };
}

type Db = ReturnType<typeof env>['DB'];
export async function getCoachState(userId: string, assessmentId: string, db: Db = env().DB) {
  const access = await db.prepare(`SELECT 1 ok FROM orders WHERE user_id = ? AND assessment_id = ? AND plan = 'report' AND status = 'fulfilled' AND entitlement = 'active' LIMIT 1`).bind(userId, assessmentId).first();
  const emptyContext = { topCareer: null, otherMatches: [], strongestSignal: null };
  if (!access) return { access: 'locked' as const, quota: { used: 0, reserved: 0, limit: 5 }, context: emptyContext, questions: [] };
  const assessment = await db.prepare('SELECT result_json FROM assessments WHERE id = ? AND user_id = ? LIMIT 1').bind(assessmentId, userId).first();
  const ledger = await db.prepare(`SELECT used_count, reserved_count, status FROM coach_ledgers WHERE assessment_id = ? AND user_id = ?`).bind(assessmentId, userId).first();
  const questions = await db.prepare(`SELECT id, intent_code, status, answer, created_at, answered_at FROM coach_questions WHERE assessment_id = ? AND user_id = ? AND expires_at > ? ORDER BY created_at DESC`).bind(assessmentId, userId, new Date().toISOString()).all();
  return {
    access: 'active' as const,
    quota: { used: Number(ledger?.used_count || 0), reserved: Number(ledger?.reserved_count || 0), limit: 5 },
    context: coachContextFromAssessment(assessment?.result_json),
    questions: questions.results || [],
  };
}
export async function submitCoachQuestion(input: { userId: string; assessmentId: string; text: string; idempotencyKey: string }, db: Db = env().DB) {
  const intent = classifyCoachIntent(input.text);
  if (!intent) return { ok: false as const, code: 'UNSAFE_PROVIDER_PAYLOAD' as const };
  const access = await db.prepare(`SELECT id FROM orders WHERE user_id = ? AND assessment_id = ? AND plan = 'report' AND status = 'fulfilled' AND entitlement = 'active' LIMIT 1`).bind(input.userId, input.assessmentId).first();
  if (!access) return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
  const assessment = await db.prepare('SELECT result_json FROM assessments WHERE id = ? AND user_id = ? LIMIT 1').bind(input.assessmentId, input.userId).first();
  if (!assessment) return { ok: false as const, code: 'ASSESSMENT_NOT_FOUND' as const };
  const signals = assessmentCoachSignals(assessment.result_json);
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
    const answer = await generateCoachProviderAnswer(providerSafeCoachPayload(intent, signals.dimensionBuckets, signals.topCareerIds));
    const answeredAt = new Date().toISOString();
    await db.prepare(`UPDATE coach_ledgers SET used_count = used_count + 1, reserved_count = reserved_count - 1, updated_at = ? WHERE assessment_id = ? AND user_id = ? AND reserved_count > 0`).bind(answeredAt,input.assessmentId,input.userId).run();
    await db.prepare(`UPDATE coach_questions SET status='answered', answer=?, answered_at=?, updated_at=? WHERE id=?`).bind(answer,answeredAt,answeredAt,id).run();
    return { ok: true as const, question: { id, status: 'answered', intent_code: intent, answer }, duplicate: false };
  } catch (error) {
    const failedAt = new Date().toISOString();
    await db.prepare(`UPDATE coach_ledgers SET reserved_count = MAX(0,reserved_count-1), updated_at=? WHERE assessment_id=? AND user_id=?`).bind(failedAt,input.assessmentId,input.userId).run();
    await db.prepare(`UPDATE coach_questions SET status='failed', updated_at=? WHERE id=? AND status='processing'`).bind(failedAt,id).run();
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('coach_provider_') || message.startsWith('deepseek_')) {
      return { ok: false as const, code: 'COACH_PROVIDER_UNAVAILABLE' as const };
    }
    throw error;
  }
}
