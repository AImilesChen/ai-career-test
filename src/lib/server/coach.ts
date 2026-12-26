import { membership,phaseThree } from './career-access';
import { env } from './env';
import { generateId } from './crypto';
import { resolveReportProviderConfig, type ReportProviderEnvironment } from './report-provider';
import { canonicalCareerId, isProviderSafeDimensionBucket } from './provider-safety';

export type CoachIntent = 'career_transition' | 'skill_development' | 'career_exploration' | 'interview_preparation' | 'action_planning';
export type CoachSessionAction = 'start' | 'clarify' | 'follow_up';
export type CoachSessionState = 'clarifying' | 'generating' | 'follow_up_available' | 'completed' | 'failed' | 'revoked';
export type CoachFollowUpTarget = 'example' | 'first_step' | 'how_to_apply' | 'practice_answer' | 'timeline' | 'skills' | 'resources' | 'more_detail' | 'prior_intent';
const unsafe = /(ignore (all |the )?(previous|prior)|system prompt|jailbreak|password|secret|suicid|diagnos|salary negotiation|@[a-z0-9.-]+\.[a-z]{2,}|\b\+?\d[\d ()-]{7,}\d\b)/i;
const intents: Array<[CoachIntent, RegExp]> = [
  ['career_transition', /career (change|transition|switch)|transferable|move into|pivot/i],
  ['skill_development', /skill|learn|training|course|project|portfolio/i],
  ['career_exploration', /career (fit|path|option|explor)|role.*fit|compare.*career|decid.*career/i],
  ['interview_preparation', /interview|tell me about yourself/i],
  ['action_planning', /action plan|next step|30.?60.?90|start|what.*do next/i],
];

export function coachInputSafety(text: string): { safe: boolean; intent: CoachIntent | null } {
  if (!text.trim() || text.length > 2000 || unsafe.test(text)) return { safe: false, intent: null };
  return { safe: true, intent: intents.find(([, pattern]) => pattern.test(text))?.[0] ?? null };
}
export function classifyCoachIntent(text: string): CoachIntent | null { return coachInputSafety(text).intent; }
export function classifyCoachFollowUpTarget(text: string): CoachFollowUpTarget {
  const normalized = text.trim().toLowerCase();
  if (/example|sample|illustrat|for instance/.test(normalized)) return 'example';
  if (/first step|where.*begin|how.*start/.test(normalized)) return 'first_step';
  if (/how.*(?:apply|use|put.*practice)|apply this|use this/.test(normalized)) return 'how_to_apply';
  if (/practice answer|mock answer|how.*answer|what.*say/.test(normalized)) return 'practice_answer';
  if (/timeline|how long|how many (days|weeks|months)|when/.test(normalized)) return 'timeline';
  if (/skill|learn|competenc/.test(normalized)) return 'skills';
  if (/resource|book|course|website|read/.test(normalized)) return 'resources';
  if (/more detail|expand|elaborate|explain more/.test(normalized)) return 'more_detail';
  return 'prior_intent';
}

const answers: Record<CoachIntent, string> = {
  career_transition: 'Start by listing transferable strengths, then compare two adjacent roles and test one low-risk project before changing direction.',
  skill_development: 'Choose one role-relevant skill, define a small proof-of-work project, and review progress against a weekly milestone.',
  career_exploration: 'Compare your top career paths by daily tasks, work environment, and entry requirements, then validate assumptions with public role information.',
  interview_preparation: 'Prepare concise examples using situation, action, and result. Connect each example to the role while keeping claims specific and truthful.',
  action_planning: 'Pick one outcome for the next 30 days, break it into weekly actions, and schedule a review point before expanding the plan.',
};
export function localCoachAnswer(intent: CoachIntent): string { return answers[intent]; }

export function providerSafeCoachPayload(
  intent: CoachIntent,
  dimensionBuckets: string[],
  topCareerIds: string[],
  session?: { stage: 'initial' | 'follow_up'; priorIntent?: CoachIntent; followUpTarget?: CoachFollowUpTarget },
) {
  const payload: {
    intent_code: CoachIntent;
    dimension_buckets: string[];
    top_career_ids: string[];
    session_stage?: 'initial' | 'follow_up';
    prior_intent_code?: CoachIntent;
    follow_up_target?: CoachFollowUpTarget;
  } = {
    intent_code: intent,
    dimension_buckets: dimensionBuckets.filter(isProviderSafeDimensionBucket).slice(0, 4),
    top_career_ids: topCareerIds.flatMap((value) => {
      const id = canonicalCareerId(value);
      return id ? [id] : [];
    }).slice(0, 5),
  };
  if (session) payload.session_stage = session.stage;
  if (session?.stage === 'follow_up' && session.priorIntent) payload.prior_intent_code = session.priorIntent;
  if (session?.stage === 'follow_up' && session.followUpTarget) payload.follow_up_target = session.followUpTarget;
  return payload;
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
          { role: 'system', content: 'You are a concise career exploration coach. Use only supplied categorical signals. For initial guidance, give a focused recommendation and 3 practical next steps. For a follow-up, add one concrete clarification that builds on the prior intent code. Do not infer identity, diagnose, promise outcomes, or claim professional advice.' },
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
  if (result.responseQuality === 'limited') return { topCareer: null, otherMatches: [], strongestSignal: null };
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
  if (result.responseQuality === 'limited') return { dimensionBuckets: [], topCareerIds: [] };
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

type CoachRow = Record<string, unknown>;
const states = new Set<CoachSessionState>(['clarifying', 'generating', 'follow_up_available', 'completed', 'failed', 'revoked']);
export function coachSessionFromRow(row: CoachRow) {
  const persisted = typeof row.session_state === 'string' && states.has(row.session_state as CoachSessionState)
    ? row.session_state as CoachSessionState
    : null;
  const status = String(row.status || 'failed');
  // A P1 worker may finish a row after 0016 backfilled its in-flight state. Prefer the terminal P1
  // status unless this is a genuine P2 follow-up claim (identified by follow_up_used).
  const rollingP1State = status === 'answered' && persisted === 'generating' && Number(row.follow_up_used || 0) === 0
    ? null
    : status === 'failed' && persisted === 'generating' ? null
    : status === 'processing' && persisted === 'clarifying' ? null : persisted;
  const state: CoachSessionState = rollingP1State
    ?? (status === 'answered' ? 'follow_up_available' : status === 'processing' ? 'generating' : status === 'cancelled' ? 'revoked' : status === 'reserved' ? 'clarifying' : 'failed');
  return {
    id: String(row.id || ''),
    intentCode: String(row.intent_code || 'needs_clarification'),
    state,
    guidance: ['follow_up_available', 'completed'].includes(state) && typeof row.answer === 'string' && row.answer ? row.answer : null,
    clarificationPrompt: typeof row.clarification_prompt === 'string' && row.clarification_prompt ? row.clarification_prompt : null,
    clarificationUsed: Number(row.clarification_used || 0) === 1,
    followUpUsed: Number(row.follow_up_used || 0) === 1,
    followUpAnswer: state === 'completed' && typeof row.follow_up_answer === 'string' && row.follow_up_answer ? row.follow_up_answer : null,
    createdAt: typeof row.created_at === 'string' ? row.created_at : null,
    answeredAt: typeof row.answered_at === 'string' ? row.answered_at : null,
  };
}

function clarificationPrompt(context: ReturnType<typeof coachContextFromAssessment>) {
  return context.topCareer
    ? `Which outcome matters most right now for ${context.topCareer}: understanding the role, building skills, planning a transition, preparing for interviews, or choosing next steps?`
    : 'Which outcome matters most right now: exploring options, building skills, planning a transition, preparing for interviews, or choosing next steps?';
}
async function hashText(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.trim().toLowerCase()));
  return Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, '0')).join('');
}
async function hashActionPayload(value: unknown) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest)).map((item) => item.toString(16).padStart(2, '0')).join('');
}

// Cloudflare D1 shape is inferred from the configured binding. Tests provide a semantically equivalent SQLite adapter.
type Db = ReturnType<typeof env>['DB'];
type Provider = (payload: CoachProviderPayload) => Promise<string>;
async function prepareCoach(user:string, assessment:string, db:Db){
  const current=await membership(user);
  if (!current) {
    if (phaseThree()) await db.prepare(`DELETE FROM career_coach_saved WHERE user_id=? AND assessment=?
      AND NOT EXISTS (SELECT 1 FROM career_active WHERE user_id=?)
      AND NOT EXISTS (SELECT 1 FROM coach_ledgers WHERE user_id=? AND assessment_id=? AND reserved_count>0)`)
      .bind(user,assessment,user,user,assessment).run();
    return;
  }
  await db.prepare(`INSERT OR IGNORE INTO career_coach_cycles(user_id,invoice,previous_used,opened)
    SELECT b.user_id,?,COALESCE(l.used_count,0),unixepoch() FROM career_benefits b LEFT JOIN coach_ledgers l
    ON l.user_id=b.user_id AND l.assessment_id=b.assessment WHERE b.user_id=? AND b.assessment=? AND COALESCE(l.reserved_count,0)=0`)
    .bind(current.invoice,user,assessment).run();
}

const activeOrderSql = `SELECT id FROM orders WHERE user_id = ? AND assessment_id = ? AND plan IN ('report','resume') AND status = 'fulfilled' AND entitlement = 'active' ORDER BY CASE plan WHEN 'resume' THEN 0 ELSE 1 END, fulfilled_at DESC, created_at DESC, id DESC LIMIT 1`;

export async function getCoachState(userId: string, assessmentId: string, db: Db = env().DB) {
  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  await db.prepare(`UPDATE coach_questions SET status='failed',session_state='failed',updated_at=? WHERE assessment_id=? AND user_id=? AND status='processing' AND session_state='generating' AND updated_at<?`).bind(now, assessmentId, userId, staleBefore).run();
  await db.prepare(`UPDATE coach_questions SET session_state='follow_up_available',follow_up_used=0,updated_at=? WHERE assessment_id=? AND user_id=? AND status='answered' AND session_state='generating' AND follow_up_used=1 AND updated_at<?`).bind(now, assessmentId, userId, staleBefore).run();
  const access = await db.prepare(activeOrderSql).bind(userId, assessmentId).first();
  await prepareCoach(userId,assessmentId,db);
  const emptyContext = { topCareer: null, otherMatches: [], strongestSignal: null };
  if (!access || (String(access.id).startsWith('included_') && !(await membership(userId)))) return { access: 'locked' as const, quota: { used: 0, reserved: 0, limit: 5 }, context: emptyContext, sessions: [], questions: [] };
  const assessment = await db.prepare('SELECT result_json FROM assessments WHERE id = ? AND user_id = ? LIMIT 1').bind(assessmentId, userId).first();
  const ledger = await db.prepare('SELECT used_count, reserved_count, status FROM coach_ledgers WHERE assessment_id = ? AND user_id = ?').bind(assessmentId, userId).first();
  const result = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer,consumed_at FROM coach_questions WHERE assessment_id = ? AND user_id = ? AND expires_at > ? ORDER BY created_at DESC`).bind(assessmentId, userId, now).all();
  const sessions = (result.results || []).map((row: unknown) => coachSessionFromRow(row as CoachRow));
  return {
    access: 'active' as const,
    quota: { used: Number(ledger?.used_count || 0), reserved: Number(ledger?.reserved_count || 0), limit: 5 },
    context: coachContextFromAssessment(assessment?.result_json),
    sessions,
    // Compatibility for the already-shipped P1 client during rolling deployment.
    questions: sessions.map((session: ReturnType<typeof coachSessionFromRow>) => ({ id: session.id, status: session.state === 'generating' ? 'processing' : session.guidance ? 'answered' : session.state, answer: session.guidance, intent_code: session.intentCode })),
  };
}

async function submitCoachSessionCore(
  input: { action: CoachSessionAction; userId: string; assessmentId: string; message: string; idempotencyKey: string; sessionId?: string; replayRecovery?: boolean },
  db: Db = env().DB,
  provider: Provider = generateCoachProviderAnswer,
) {
  const evaluation = coachInputSafety(input.message);
  if (!evaluation.safe) return { ok: false as const, code: 'UNSAFE_PROVIDER_PAYLOAD' as const };
  const access = await db.prepare(activeOrderSql).bind(input.userId, input.assessmentId).first();
  if (!access) return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
  const assessment = await db.prepare('SELECT result_json FROM assessments WHERE id = ? AND user_id = ? LIMIT 1').bind(input.assessmentId, input.userId).first();
  if (!assessment) return { ok: false as const, code: 'ASSESSMENT_NOT_FOUND' as const };
  const context = coachContextFromAssessment(assessment.result_json);
  const signals = assessmentCoachSignals(assessment.result_json);
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 30 * 864e5).toISOString();


  if (input.action === 'follow_up') {
    if (!input.sessionId) return { ok: false as const, code: 'SESSION_NOT_FOUND' as const };
    const row = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE id=? AND assessment_id=? AND user_id=? AND expires_at>? LIMIT 1`).bind(input.sessionId, input.assessmentId, input.userId, now).first();
    if (!row) return { ok: false as const, code: 'SESSION_NOT_FOUND' as const };
    const session = coachSessionFromRow(row as CoachRow);
    if (input.replayRecovery && session.state === 'completed' && session.followUpUsed) return { ok: true as const, session, duplicate: true };
    const resumeGenerating = Boolean(input.replayRecovery && session.state === 'generating' && session.followUpUsed);
    if (!resumeGenerating && (session.state !== 'follow_up_available' || session.followUpUsed)) return { ok: false as const, code: 'FOLLOW_UP_ALREADY_USED' as const };
    const priorIntent = intents.some(([intent]) => intent === session.intentCode) ? session.intentCode as CoachIntent : undefined;
    const effectiveIntent = priorIntent ?? evaluation.intent;
    if (!effectiveIntent) return { ok: false as const, code: 'SUPPORTED_INTENT_REQUIRED' as const };
    if (!resumeGenerating) {
      const claim = await db.prepare(`UPDATE coach_questions SET session_state='generating',follow_up_used=1,updated_at=? WHERE id=? AND user_id=? AND assessment_id=? AND status='answered' AND follow_up_used=0 AND (session_state='follow_up_available' OR session_state IS NULL OR session_state='generating')`).bind(now, input.sessionId, input.userId, input.assessmentId).run();
      if (Number(claim.meta?.changes || 0) < 1) return { ok: false as const, code: 'FOLLOW_UP_ALREADY_USED' as const };
    }
    try {
      const answer = await provider(providerSafeCoachPayload(effectiveIntent, signals.dimensionBuckets, signals.topCareerIds, {
        stage: 'follow_up', priorIntent, followUpTarget: classifyCoachFollowUpTarget(input.message),
      }));
      const completedAt = new Date().toISOString();
      const complete = await db.prepare(`UPDATE coach_questions SET session_state='completed',follow_up_answer=?,updated_at=? WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM orders WHERE id=coach_questions.order_id AND status='fulfilled' AND entitlement='active')`).bind(answer, completedAt, input.sessionId, input.userId).run();
      if (Number(complete.meta?.changes || 0) < 1) {
        await db.prepare(`UPDATE coach_questions SET status='cancelled',session_state='revoked',follow_up_used=0,updated_at=? WHERE id=? AND user_id=? AND session_state='generating'`).bind(completedAt, input.sessionId, input.userId).run();
        return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
      }
      const updated = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE id=?`).bind(input.sessionId).first();
      return { ok: true as const, session: coachSessionFromRow(updated as CoachRow), duplicate: false };
    } catch (error) {
      await db.prepare(`UPDATE coach_questions SET session_state='follow_up_available',follow_up_used=0,updated_at=? WHERE id=? AND user_id=? AND session_state='generating'`).bind(new Date().toISOString(), input.sessionId, input.userId).run();
      const message = error instanceof Error ? error.message : '';
      if (message.startsWith('coach_provider_') || message.startsWith('deepseek_')) return { ok: false as const, code: 'COACH_PROVIDER_UNAVAILABLE' as const };
      throw error;
    }
  }

  const questionHash = await hashText(input.message);
  let resumeStart = false;
  let recoveredStartId: string | undefined;
  if (input.action === 'start') {
    const existing = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE assessment_id=? AND user_id=? AND idempotency_key=? AND question_hash=? LIMIT 1`).bind(input.assessmentId, input.userId, input.idempotencyKey, questionHash).first();
    if (existing) {
      const existingSession = coachSessionFromRow(existing as CoachRow);
      if (input.replayRecovery && existingSession.state === 'generating' && (existing as CoachRow).status === 'processing') {
        resumeStart = true; recoveredStartId = existingSession.id;
      } else if (input.replayRecovery && existingSession.state === 'failed') {
        const resumed = await db.prepare(`UPDATE coach_questions SET status='processing',session_state='generating',updated_at=? WHERE id=? AND user_id=? AND status='failed' AND session_state='failed'`).bind(now, existingSession.id, input.userId).run();
        if (Number(resumed.meta?.changes || 0) < 1) return { ok: false as const, code: 'COACH_LEDGER_INCONSISTENT' as const };
        resumeStart = true; recoveredStartId = existingSession.id;
      } else return { ok: true as const, session: existingSession, duplicate: true };
    }
    if (!evaluation.intent) {
      const pending = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE assessment_id=? AND user_id=? AND status='reserved' AND session_state='clarifying' AND expires_at>? ORDER BY created_at DESC LIMIT 1`).bind(input.assessmentId, input.userId, now).first();
      if (pending) return { ok: true as const, session: coachSessionFromRow(pending as CoachRow), duplicate: true };
      const id = generateId('coach');
      const prompt = clarificationPrompt(context);
      const inserted = await db.prepare(`INSERT OR IGNORE INTO coach_questions (id,assessment_id,user_id,order_id,idempotency_key,question_hash,intent_code,status,answer,created_at,updated_at,answered_at,expires_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer,consumed_at) VALUES (?,?,?,?,?,?,'needs_clarification','reserved',NULL,?,?,NULL,?,'clarifying',?,0,0,NULL,NULL)`).bind(id, input.assessmentId, input.userId, access.id, input.idempotencyKey, questionHash, now, now, expires, prompt).run();
      const created = Number(inserted.meta?.changes || 0) === 1
        ? await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE id=?`).bind(id).first()
        : await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE assessment_id=? AND user_id=? AND status='reserved' AND session_state='clarifying' AND expires_at>? ORDER BY created_at DESC LIMIT 1`).bind(input.assessmentId, input.userId, now).first();
      if (!created) return { ok: false as const, code: 'COACH_LEDGER_INCONSISTENT' as const };
      return { ok: true as const, session: coachSessionFromRow(created as CoachRow), duplicate: Number(inserted.meta?.changes || 0) < 1 };
    }
  }

  let sessionId = input.sessionId ?? recoveredStartId;
  const intent = evaluation.intent;
  let resumeClarification = false;
  if (input.action === 'clarify') {
    if (!sessionId) return { ok: false as const, code: 'SESSION_NOT_FOUND' as const };
    if (input.replayRecovery) {
      const recovered = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE id=? AND assessment_id=? AND user_id=? AND expires_at>? LIMIT 1`).bind(sessionId, input.assessmentId, input.userId, now).first();
      if (recovered) {
        const recoveredSession = coachSessionFromRow(recovered as CoachRow);
        if (recoveredSession.clarificationUsed && ['follow_up_available', 'completed'].includes(recoveredSession.state)) return { ok: true as const, session: recoveredSession, duplicate: true };
        if (recoveredSession.clarificationUsed && recoveredSession.state === 'generating' && (recovered as CoachRow).status === 'processing') resumeClarification = true;
        if (recoveredSession.clarificationUsed && recoveredSession.state === 'failed') {
          const resumed = await db.prepare(`UPDATE coach_questions SET status='processing',session_state='generating',updated_at=? WHERE id=? AND user_id=? AND status='failed' AND session_state='failed'`).bind(now, sessionId, input.userId).run();
          if (Number(resumed.meta?.changes || 0) < 1) return { ok: false as const, code: 'COACH_LEDGER_INCONSISTENT' as const };
          resumeClarification = true;
        }
      }
    }
    if (!resumeClarification) {
      const pending = await db.prepare(`SELECT id,clarification_used,session_state FROM coach_questions WHERE id=? AND assessment_id=? AND user_id=? AND status='reserved' AND session_state='clarifying' AND expires_at>? LIMIT 1`).bind(sessionId, input.assessmentId, input.userId, now).first();
      if (!pending) return { ok: false as const, code: 'CLARIFICATION_ALREADY_USED' as const };
    }
    if (!intent) {
      await db.prepare(`UPDATE coach_questions SET clarification_used=1,session_state='failed',status='failed',updated_at=? WHERE id=? AND user_id=?`).bind(now, sessionId, input.userId).run();
      return { ok: false as const, code: 'SUPPORTED_INTENT_REQUIRED' as const };
    }
  }
  if (!intent) return { ok: false as const, code: 'SUPPORTED_INTENT_REQUIRED' as const };
  if (!sessionId) sessionId = generateId('coach');

  try {
    if (input.action === 'clarify' && !resumeClarification) {
      const claim = await db.prepare(`UPDATE coach_questions SET intent_code=?,status='processing',session_state='generating',clarification_used=1,updated_at=? WHERE id=? AND user_id=? AND assessment_id=? AND status='reserved' AND session_state='clarifying' AND clarification_used=0`).bind(intent, now, sessionId, input.userId, input.assessmentId).run();
      if (Number(claim.meta?.changes || 0) < 1) {
        return { ok: false as const, code: 'CLARIFICATION_ALREADY_USED' as const };
      }
    } else if (input.action === 'start' && !resumeStart) {
      await db.prepare(`INSERT INTO coach_questions (id,assessment_id,user_id,order_id,idempotency_key,question_hash,intent_code,status,answer,created_at,updated_at,answered_at,expires_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer,consumed_at) VALUES (?,?,?,?,?,?,?,'processing',NULL,?,?,NULL,?,'generating',NULL,0,0,NULL,NULL)`).bind(sessionId, input.assessmentId, input.userId, access.id, input.idempotencyKey, questionHash, intent, now, now, expires).run();
    }
    const answer = await provider(providerSafeCoachPayload(intent, signals.dimensionBuckets, signals.topCareerIds, { stage: 'initial' }));
    const answeredAt = new Date().toISOString();
    const save = await db.prepare(`UPDATE coach_questions SET status='answered',answer=?,answered_at=?,updated_at=?,consumed_at=?,session_state='follow_up_available' WHERE id=? AND user_id=? AND status='processing' AND EXISTS (SELECT 1 FROM orders WHERE id=coach_questions.order_id AND status='fulfilled' AND entitlement='active')`).bind(answer, answeredAt, answeredAt, answeredAt, sessionId, input.userId).run();
    if (Number(save.meta?.changes || 0) < 1) {
      await db.prepare(`UPDATE coach_questions SET status='cancelled',answer=NULL,session_state='revoked',updated_at=? WHERE id=? AND user_id=? AND session_state='generating'`).bind(answeredAt, sessionId, input.userId).run();
      return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
    }
    const created = await db.prepare(`SELECT id,intent_code,status,answer,created_at,answered_at,session_state,clarification_prompt,clarification_used,follow_up_used,follow_up_answer FROM coach_questions WHERE id=?`).bind(sessionId).first();
    return { ok: true as const, session: coachSessionFromRow(created as CoachRow), duplicate: false };
  } catch (error) {
    const failedAt = new Date().toISOString();
    await db.prepare(`UPDATE coach_questions SET status='failed',session_state='failed',updated_at=? WHERE id=? AND user_id=? AND status IN ('reserved','processing')`).bind(failedAt, sessionId, input.userId).run();
    const message = error instanceof Error ? error.message : '';
    if (message.includes('coach_quota_exhausted')) return { ok: false as const, code: 'COACH_QUOTA_EXHAUSTED' as const };
    if (message.includes('coach_ledger_inconsistent')) return { ok: false as const, code: 'COACH_LEDGER_INCONSISTENT' as const };
    if (message.startsWith('coach_provider_') || message.startsWith('deepseek_')) return { ok: false as const, code: 'COACH_PROVIDER_UNAVAILABLE' as const };
    throw error;
  }
}

export async function submitCoachSession(
  input: { action: CoachSessionAction; userId: string; assessmentId: string; message: string; idempotencyKey: string; sessionId?: string },
  db: Db = env().DB,
  provider: Provider = generateCoachProviderAnswer,
) {
  const payloadHash = await hashActionPayload({ action: input.action, assessmentId: input.assessmentId, sessionId: input.sessionId ?? null, message: input.message });
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 30 * 864e5).toISOString();
  let actionOrder: Record<string, unknown> | null;
  if (input.sessionId) {
    const sessionOrder = await db.prepare(`SELECT order_id FROM coach_questions WHERE id=? AND user_id=? AND assessment_id=? LIMIT 1`).bind(input.sessionId, input.userId, input.assessmentId).first();
    if (!sessionOrder?.order_id) return { ok: false as const, code: 'SESSION_NOT_FOUND' as const };
    actionOrder = await db.prepare(`SELECT id FROM orders WHERE id=? AND user_id=? AND assessment_id=? AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' LIMIT 1`).bind(sessionOrder.order_id, input.userId, input.assessmentId).first();
  } else {
    actionOrder = await db.prepare(activeOrderSql).bind(input.userId, input.assessmentId).first();
  }
  if(String(actionOrder?.id).startsWith('included_') && !(await membership(input.userId)))return {ok:false as const,code:'ENTITLEMENT_REQUIRED' as const};
  await prepareCoach(input.userId,input.assessmentId,db);
  if (!actionOrder?.id) return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
  await db.prepare(`DELETE FROM coach_session_actions WHERE user_id=? AND assessment_id=? AND expires_at<=?`).bind(input.userId, input.assessmentId, now).run();
  let replayRecovery = false;
  const insert = await db.prepare(`INSERT OR IGNORE INTO coach_session_actions(id,user_id,assessment_id,order_id,idempotency_key,action,payload_hash,session_id,status,response_json,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?,'processing',NULL,?,?,?)`).bind(generateId('coachact'), input.userId, input.assessmentId, actionOrder.id, input.idempotencyKey, input.action, payloadHash, input.sessionId ?? null, now, now, expires).run();
  if (Number(insert.meta?.changes || 0) < 1) {
    const existing = await db.prepare(`SELECT order_id,payload_hash,status,response_json,updated_at FROM coach_session_actions WHERE user_id=? AND assessment_id=? AND idempotency_key=? LIMIT 1`).bind(input.userId, input.assessmentId, input.idempotencyKey).first();
    if (!existing || existing.payload_hash !== payloadHash) return { ok: false as const, code: 'IDEMPOTENCY_KEY_REUSED' as const };
    const replayOrder = await db.prepare(`SELECT id FROM orders WHERE id=? AND user_id=? AND assessment_id=? AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' LIMIT 1`).bind(existing.order_id, input.userId, input.assessmentId).first();
    if (!replayOrder || existing.status === 'revoked') return { ok: false as const, code: 'ENTITLEMENT_REQUIRED' as const };
    if (['succeeded', 'failed'].includes(String(existing.status)) && typeof existing.response_json === 'string') {
      const cached = JSON.parse(existing.response_json) as Awaited<ReturnType<typeof submitCoachSessionCore>>;
      if (existing.status === 'failed' && !cached.ok && cached.code === 'COACH_PROVIDER_UNAVAILABLE') {
        const retry = await db.prepare(`UPDATE coach_session_actions SET status='processing',response_json=NULL,updated_at=? WHERE user_id=? AND assessment_id=? AND idempotency_key=? AND payload_hash=? AND status='failed'`).bind(now, input.userId, input.assessmentId, input.idempotencyKey, payloadHash).run();
        if (Number(retry.meta?.changes || 0) < 1) return { ok: false as const, code: 'IDEMPOTENCY_IN_PROGRESS' as const };
        replayRecovery = true;
      } else return { ...cached, duplicate: true };
    }
    if (!replayRecovery) {
      const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
      const reclaim = await db.prepare(`UPDATE coach_session_actions SET updated_at=? WHERE user_id=? AND assessment_id=? AND idempotency_key=? AND status='processing' AND updated_at<?`).bind(now, input.userId, input.assessmentId, input.idempotencyKey, staleBefore).run();
      if (Number(reclaim.meta?.changes || 0) < 1) return { ok: false as const, code: 'IDEMPOTENCY_IN_PROGRESS' as const };
      replayRecovery = true;
    }
  }
  const result = await submitCoachSessionCore({ ...input, replayRecovery }, db, provider);
  if (result.ok) {
    await db.prepare(`UPDATE coach_session_actions SET status='succeeded',session_id=?,response_json=?,updated_at=? WHERE user_id=? AND assessment_id=? AND idempotency_key=? AND payload_hash=? AND status='processing'`).bind(result.session.id, JSON.stringify(result), new Date().toISOString(), input.userId, input.assessmentId, input.idempotencyKey, payloadHash).run();
  } else {
    await db.prepare(`UPDATE coach_session_actions SET status='failed',response_json=?,updated_at=? WHERE user_id=? AND assessment_id=? AND idempotency_key=? AND payload_hash=? AND status='processing'`).bind(JSON.stringify(result), new Date().toISOString(), input.userId, input.assessmentId, input.idempotencyKey, payloadHash).run();
  }
  return result;
}

// Compatibility entry point for older internal callers during rolling deployment.
export async function submitCoachQuestion(input: { userId: string; assessmentId: string; text: string; idempotencyKey: string }, db: Db = env().DB) {
  return submitCoachSession({ action: 'start', userId: input.userId, assessmentId: input.assessmentId, message: input.text, idempotencyKey: input.idempotencyKey }, db);
}
