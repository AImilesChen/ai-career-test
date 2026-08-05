import { JourneyError, normalizeMoney } from '@/lib/journey-contract';
import { constantTimeEqual } from './crypto';
import { env } from './env';
import { journeyJson, publicJourneyEnabled, requireJourneyAccess, type JourneyDb } from './journey';
import { getCsrfTokenFromHeader } from './session';

type Row = Record<string, unknown>;
type MockStatus = 'draft' | 'active' | 'paused' | 'completed';
type MockAction = 'start' | 'pause' | 'resume';
type MockInput = { career: string; targetId: string | null; interviewType: 'behavioral' | 'situational' | 'role_specific'; difficulty: 'standard' | 'advanced'; questionCount: number };
export type NegotiationInput = { caseName: string; role: string; level: string; location: string; currency: string; payPeriod: 'annual' | 'monthly' | 'hourly'; baseMinor: number; bonusMinor: number | null; equityNote: string; benefitsNote: string; idealMinor: number; minimumMinor: number; nonCompensationPriorities: string };
export type NegotiationScenario = { scenarioType: 'accept' | 'counter' | 'non_cash'; content: { title: string; summary: string; talkingPoints: string[] } };
export type NegotiationScript = { channel: 'email' | 'phone'; scriptText: string; userEditable: true };

const db = () => env().DB as JourneyDb;
const DAY = 86_400_000;
const RESOURCE_ID = /^[A-Za-z][A-Za-z0-9_-]{7,179}$/;
const now = () => new Date().toISOString();
const makeId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;

function fail(code: 'RESOURCE_NOT_FOUND' | 'VERSION_CONFLICT' | 'INVALID_STATE_TRANSITION' | 'IDEMPOTENCY_KEY_REQUIRED' | 'JSON_REQUIRED', status: number, message?: string): never { throw new JourneyError(code, status, message); }
function strictObject(value: unknown, allowed: readonly string[], required: readonly string[] = []): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('JSON_REQUIRED', 422);
  const body = value as Row;
  if (Object.keys(body).some((key) => !allowed.includes(key)) || required.some((key) => !Object.prototype.hasOwnProperty.call(body, key))) fail('JSON_REQUIRED', 422);
  return body;
}
function text(value: unknown, max: number, required = true): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if ((required && !result) || result.length > max) fail('JSON_REQUIRED', 422);
  return result;
}
function resource(value: unknown, nullable = false): string | null {
  if (nullable && (value === null || value === undefined || value === '')) return null;
  const result = text(value, 180);
  if (!RESOURCE_ID.test(result)) fail('JSON_REQUIRED', 422);
  return result;
}
function requireFlag(flag: 'TEXT_MOCK_INTERVIEW_ENABLED' | 'NEGOTIATION_PLANNER_ENABLED'): void { if (!publicJourneyEnabled(flag)) throw new JourneyError('FEATURE_DISABLED', 404); }
function assertCsrf(request: Request, token: string): void {
  const cookie = getCsrfTokenFromHeader(request) || '';
  const header = request.headers.get('x-csrf-token') || '';
  if (!token || !cookie || !header || !constantTimeEqual(token, cookie) || !constantTimeEqual(token, header)) throw new JourneyError('CSRF_REJECTED', 403);
}
function requestKey(request: Request): string {
  const value = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(value)) fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  return value;
}
function parseEtag(request: Request): number {
  const match = /^(?:W\/)?"([1-9]\d*)"$/.exec(request.headers.get('if-match') || '');
  if (!match) fail('VERSION_CONFLICT', 409);
  return Number(match[1]);
}
function etag(version: number): string { return `"${version}"`; }
async function hash(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
async function batch(statements: ReturnType<JourneyDb['prepare']>[]): Promise<void> {
  const database = db();
  if (!database.batch) throw new JourneyError('INVALID_STATE_TRANSITION', 503, 'Atomic D1 batch support is required.');
  await database.batch(statements);
}
const assertPreviousChange = () => db().prepare('SELECT CASE WHEN changes()=1 THEN 1 ELSE abs(-9223372036854775808) END');
type JourneyActor = Awaited<ReturnType<typeof requireJourneyAccess>>;
async function authorizeWrite(request: Request, flag: 'TEXT_MOCK_INTERVIEW_ENABLED' | 'NEGOTIATION_PLANNER_ENABLED'): Promise<JourneyActor> {
  requireFlag(flag);
  const actor = await requireJourneyAccess(request, flag);
  if (typeof actor.csrfToken === 'string') assertCsrf(request, actor.csrfToken);
  return actor;
}
async function rateLimit(userId: string, action: string, limit = 60): Promise<void> {
  const windowStart = Math.floor(Date.now() / 60_000) * 60;
  const result = await db().prepare(`INSERT INTO growth_rate_limits (user_key,action_code,window_start,request_count,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(user_key,action_code,window_start) DO UPDATE SET request_count=request_count+1,updated_at=excluded.updated_at WHERE request_count<? RETURNING request_count`).bind(userId, action, windowStart, now(), limit).first<Row>();
  if (!result) throw new JourneyError('INVALID_STATE_TRANSITION', 429);
}
async function replay(table: 'mock_interview_jobs' | 'negotiation_generation_jobs', userId: string, key: string, operation: string, requestHash: string): Promise<Row | null> {
  await db().prepare(`DELETE FROM ${table} WHERE expires_at IS NOT NULL AND expires_at<=?`).bind(now()).run();
  const row = await db().prepare(`SELECT operation_code,request_hash,status,response_json FROM ${table} WHERE user_id=? AND idempotency_key=? LIMIT 1`).bind(userId, key).first<Row>();
  if (!row) return null;
  if (row.operation_code !== operation || row.request_hash !== requestHash) fail('VERSION_CONFLICT', 409);
  if (row.status === 'completed' && row.response_json) return JSON.parse(String(row.response_json)) as Row;
  fail('VERSION_CONFLICT', 409);
}
function jobStatement(table: 'mock_interview_jobs' | 'negotiation_generation_jobs', parentColumn: 'session_id' | 'case_id', parentId: string, userId: string, key: string, operation: string, requestHash: string, response: Row, at: string) {
  return db().prepare(`INSERT INTO ${table} (id,${parentColumn},user_id,idempotency_key,request_hash,status,result_id,created_at,updated_at,operation_code,response_json,expires_at) VALUES (?,?,?,?,?,'completed',?,?,?,?,?,?)`).bind(makeId('job'), parentId, userId, key, requestHash, parentId, at, at, operation, JSON.stringify(response), new Date(Date.now() + DAY).toISOString());
}

export function validateCreateMockInterviewInput(value: unknown): MockInput {
  const body = strictObject(value, ['career', 'targetId', 'interviewType', 'difficulty', 'questionCount'], ['career', 'interviewType', 'difficulty', 'questionCount']);
  const interviewType = String(body.interviewType);
  const difficulty = String(body.difficulty);
  const questionCount = Number(body.questionCount);
  if (!['behavioral', 'situational', 'role_specific'].includes(interviewType) || !['standard', 'advanced'].includes(difficulty) || !Number.isSafeInteger(questionCount) || questionCount < 5 || questionCount > 8) fail('JSON_REQUIRED', 422);
  return { career: text(body.career, 120), targetId: resource(body.targetId, true), interviewType: interviewType as MockInput['interviewType'], difficulty: difficulty as MockInput['difficulty'], questionCount };
}

const QUESTION_STEMS = [
  'Tell me about a time you handled a difficult priority for',
  'Describe a cross-functional decision you made while working as',
  'Give an example of how you measured the result of your work as',
  'Tell me about a setback and what you changed afterward as',
  'Describe how you communicated a complex trade-off as',
  'How would you approach an ambiguous first 30 days as',
  'Tell me about a time you improved a process while working as',
  'What confirmed experience best prepares you to succeed as',
];
export function buildInterviewQuestions(input: MockInput, target?: { roleTitle?: string; jdText?: string }): Array<{ position: number; promptText: string }> {
  const role = target?.roleTitle?.trim() || input.career;
  return QUESTION_STEMS.slice(0, input.questionCount).map((stem, position) => ({ position, promptText: `${stem} ${role}?` }));
}
export function buildInterviewFeedback(answer: string): { structureCode: string; relevanceCode: string; specificityCode: string; evidenceQualityCode: string; evidenceQuote: string | null } {
  const value = answer.trim();
  if (!value || value.length > 6000) fail('JSON_REQUIRED', 422);
  const hasEvidence = value.length >= 40 && (/\b\d+(?:[.,]\d+)*(?:%|x)?\b/i.test(value) || /\b(?:led|built|improved|reduced|increased|delivered|launched|coordinated|managed)\b/i.test(value));
  return {
    structureCode: /\b(?:situation|task|action|result|then|finally)\b/i.test(value) || value.length >= 100 ? 'clear' : 'developing',
    relevanceCode: value.length >= 20 ? 'focused' : 'developing',
    specificityCode: /\b\d+(?:[.,]\d+)*(?:%|x)?\b/i.test(value) || value.length >= 80 ? 'specific' : 'general',
    evidenceQualityCode: hasEvidence ? 'evidence_present' : 'insufficient_evidence',
    evidenceQuote: hasEvidence ? value.slice(0, 240) : null,
  };
}

export function buildInterviewTurn(answer: string, _question: string, career: string) {
  const codes = buildInterviewFeedback(answer);
  const value = answer.trim();
  const hasContext = /\b(?:when|while|at|during|situation|context|team|project)\b/i.test(value);
  const hasAction = /\b(?:I|my)\s+(?:led|built|created|changed|decided|coordinated|managed|implemented|proposed|tested|owned)\b/i.test(value);
  const hasResult = /\b(?:result|outcome|impact|improved|reduced|increased|delivered|launched)\b/i.test(value) || /\b\d+(?:[.,]\d+)*(?:%|x)?\b/i.test(value);
  const hasMeasure = /\b\d+(?:[.,]\d+)*(?:%|x)?\b/i.test(value);
  const strengths = [
    ...(codes.relevanceCode === 'focused' ? ['Your answer stayed connected to the question.'] : []),
    ...(hasAction ? ['You made your own contribution visible.'] : []),
    ...(hasResult ? ['You included an outcome or evidence.'] : []),
  ];
  const improvements = [
    ...(!hasContext ? ['Add enough context to make the challenge clear.'] : []),
    ...(!hasAction ? ['State the specific action you personally took.'] : []),
    ...(!hasResult ? ['Close with a measurable result or observable impact.'] : []),
  ];
  const followUpPrompt = !hasAction
    ? `What did you personally do in that situation as ${career}?`
    : !hasResult
      ? 'What changed as a result, and how did you measure the impact?'
      : !hasMeasure
        ? 'How did you measure the result, and what evidence shows the impact?'
        : !hasContext
          ? 'What was the situation and why was it difficult at the time?'
          : 'What trade-off did you make, and what would you do differently next time?';
  return {
    followUpPrompt,
    feedback: {
      ...codes,
      summary: improvements.length ? `${strengths[0] || 'You answered the question.'} ${improvements[0]}` : 'Strong, specific answer with clear ownership and evidence.',
      strengths: strengths.length ? strengths : ['You provided a direct answer.'],
      improvements: improvements.length ? improvements : ['Keep the same clarity in your next answer.'],
    },
  };
}

export function buildInterviewSummary(feedback: Array<{ structureCode: unknown; relevanceCode: unknown; specificityCode: unknown; evidenceQualityCode: unknown }>) {
  const total = feedback.length;
  const counts = {
    clearStructure: feedback.filter((item) => item.structureCode === 'clear').length,
    focused: feedback.filter((item) => item.relevanceCode === 'focused').length,
    specific: feedback.filter((item) => item.specificityCode === 'specific').length,
    evidencePresent: feedback.filter((item) => item.evidenceQualityCode === 'evidence_present').length,
  };
  const focus = [
    ...(counts.clearStructure < total ? ['Use a clear situation, action, and result structure.'] : []),
    ...(counts.specific < total ? ['Replace general claims with concrete details.'] : []),
    ...(counts.evidencePresent < total ? ['Add measurable outcomes or observable evidence.'] : []),
  ];
  return { totalAnswers: total, ...counts, strengths: [counts.focused === total ? 'Your answers stayed relevant.' : 'You completed the full interview.'], nextSteps: focus.length ? focus : ['Keep practicing with the same level of ownership and evidence.'] };
}
export function nextInterviewStatus(status: MockStatus, action: MockAction): MockStatus {
  const transitions: Record<string, MockStatus> = { 'draft:start': 'active', 'active:pause': 'paused', 'paused:resume': 'active' };
  const next = transitions[`${status}:${action}`];
  if (!next) fail('INVALID_STATE_TRANSITION', 409);
  return next;
}

export function validateCreateNegotiationInput(value: unknown): NegotiationInput {
  const allowed = ['caseName', 'role', 'level', 'location', 'currency', 'payPeriod', 'baseMinor', 'bonusMinor', 'equityNote', 'benefitsNote', 'idealMinor', 'minimumMinor', 'nonCompensationPriorities'];
  const body = strictObject(value, allowed, ['caseName', 'role', 'currency', 'payPeriod', 'baseMinor', 'idealMinor', 'minimumMinor']);
  const currency = String(body.currency || '').toUpperCase();
  if (!new Set(['USD', 'EUR', 'GBP', 'CAD', 'AUD']).has(currency)) fail('JSON_REQUIRED', 422);
  const payPeriod = String(body.payPeriod);
  const baseMinor = Number(body.baseMinor); const idealMinor = Number(body.idealMinor); const minimumMinor = Number(body.minimumMinor);
  normalizeMoney(currency, baseMinor); normalizeMoney(currency, idealMinor); normalizeMoney(currency, minimumMinor);
  const bonusMinor = body.bonusMinor === null || body.bonusMinor === undefined || body.bonusMinor === '' ? null : Number(body.bonusMinor);
  if (bonusMinor !== null) normalizeMoney(currency, bonusMinor);
  if (!['annual', 'monthly', 'hourly'].includes(payPeriod) || baseMinor < 0 || minimumMinor < 0 || idealMinor < minimumMinor) fail('JSON_REQUIRED', 422);
  return { caseName: text(body.caseName, 160), role: text(body.role, 120), level: text(body.level, 80, false), location: text(body.location, 120, false), currency, payPeriod: payPeriod as NegotiationInput['payPeriod'], baseMinor, bonusMinor, equityNote: text(body.equityNote, 1000, false), benefitsNote: text(body.benefitsNote, 1000, false), idealMinor, minimumMinor, nonCompensationPriorities: text(body.nonCompensationPriorities, 1200, false) };
}
function displayMoney(currency: string, minorUnits: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minorUnits / 100);
}
export function buildNegotiationScenarios(input: NegotiationInput): NegotiationScenario[] {
  return [
    { scenarioType: 'accept', content: { title: 'Accept the offer', summary: 'Confirm the written terms before accepting.', talkingPoints: ['Confirm base pay, bonus, equity, benefits, start date, and role scope in writing.', 'Accept only the terms you have reviewed.'] } },
    { scenarioType: 'counter', content: { title: 'Make a counterproposal', summary: 'Use your stated target, not an unverified market estimate.', talkingPoints: [`State your requested amount: ${displayMoney(input.currency, input.idealMinor)} per ${input.payPeriod}.`, `Keep your stated minimum private: ${displayMoney(input.currency, input.minimumMinor)} per ${input.payPeriod}.`, 'Tie the request to role scope and the offer facts you entered.'] } },
    { scenarioType: 'non_cash', content: { title: 'Discuss non-cash terms', summary: 'Discuss terms beyond base compensation.', talkingPoints: [input.nonCompensationPriorities || 'Discuss role scope, start date, review timing, learning support, or flexibility.', 'Ask for every agreed term in writing.'] } },
  ];
}
export function buildNegotiationScripts(input: NegotiationInput, scenarios: NegotiationScenario[]): NegotiationScript[] {
  if (scenarios.length !== 3) fail('INVALID_STATE_TRANSITION', 422);
  return [
    { channel: 'email', userEditable: true, scriptText: `Thank you for the ${input.role} offer. I appreciate the opportunity. Based on the offer details and role scope we discussed, I would like to propose ${displayMoney(input.currency, input.idealMinor)} for the ${input.payPeriod} base amount. I am also open to discussing the non-cash terms listed in my priorities. Please treat this as a draft for discussion.` },
    { channel: 'phone', userEditable: true, scriptText: `Thank you for the offer. I am excited about the ${input.role} role. I would like to discuss the written terms and propose ${displayMoney(input.currency, input.idealMinor)} for the ${input.payPeriod} base amount. If base pay cannot change, I would like to discuss the non-cash priorities I entered.` },
  ];
}

async function ownedSession(userId: string, id: string): Promise<Row> {
  const row = await db().prepare(`SELECT * FROM mock_interview_sessions WHERE id=? AND user_id=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1`).bind(id, userId, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404); return row;
}
async function ownedCase(userId: string, id: string): Promise<Row> {
  const row = await db().prepare(`SELECT * FROM negotiation_cases WHERE id=? AND user_id=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>? LIMIT 1`).bind(id, userId, now()).first<Row>();
  if (!row) fail('RESOURCE_NOT_FOUND', 404); return row;
}
function sessionDto(row: Row): Row { return { id: row.id, career: row.career_title, targetId: row.target_id, interviewType: row.interview_type, difficulty: row.difficulty, status: row.status, currentQuestion: Number(row.current_question), questionCount: Number(row.question_count), version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at }; }
function caseDto(row: Row): Row { return { id: row.id, caseName: row.case_name, role: row.role_title, level: row.level, location: row.location, currency: row.currency, payPeriod: row.pay_period, status: row.status, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at }; }

export async function listMockInterviews(request: Request): Promise<Row> {
  requireFlag('TEXT_MOCK_INTERVIEW_ENABLED'); const session = await requireJourneyAccess(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); await rateLimit(session.userId, 'mock_list', 120);
  const rows = await db().prepare(`SELECT * FROM mock_interview_sessions WHERE user_id=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(session.userId, now()).all<Row>();
  return { sessions: rows.results.map(sessionDto) };
}
export async function createMockInterview(request: Request): Promise<Row> {
  requireFlag('TEXT_MOCK_INTERVIEW_ENABLED'); const session = await requireJourneyAccess(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); if (typeof session.csrfToken === 'string') assertCsrf(request, session.csrfToken);
  const key = requestKey(request); const input = validateCreateMockInterviewInput(await journeyJson(request)); const requestHash = await hash({ operation: 'create', input });
  const previous = await replay('mock_interview_jobs', session.userId, key, 'create', requestHash); if (previous) return previous;
  await rateLimit(session.userId, 'mock_create', 20);
  let target: { roleTitle?: string; jdText?: string } | undefined;
  if (input.targetId) { const row = await db().prepare('SELECT role_title,jd_text FROM journey_targets WHERE target_id=? AND user_id=? AND delete_at>? LIMIT 1').bind(input.targetId, session.userId, now()).first<Row>(); if (!row) fail('RESOURCE_NOT_FOUND', 404); target = { roleTitle: String(row.role_title || ''), jdText: String(row.jd_text || '') }; }
  const id = makeId('mock_session'); const at = now(); const questions = buildInterviewQuestions(input, target); const response: Row = { session: { id, ...input, status: 'draft', currentQuestion: 0, version: 1 } };
  await batch([db().prepare(`INSERT INTO mock_interview_sessions (id,user_id,target_id,interview_type,difficulty,status,current_question,question_count,version,created_at,updated_at,delete_at,career_title) VALUES (?,?,?,?,?,'draft',0,?,1,?,?,?,?)`).bind(id, session.userId, input.targetId, input.interviewType, input.difficulty, input.questionCount, at, at, new Date(Date.now() + 30 * DAY).toISOString(), input.career), ...questions.map((question) => db().prepare('INSERT INTO mock_interview_questions (id,session_id,position,prompt_text,created_at,question_kind) VALUES (?,?,?,?,?,?)').bind(makeId('mock_question'), id, question.position, question.promptText, at, question.position === 0 ? 'opening' : 'planned')), jobStatement('mock_interview_jobs', 'session_id', id, session.userId, key, 'create', requestHash, response, at)]);
  return response;
}
export async function getMockInterview(request: Request, id: string): Promise<Row> {
  requireFlag('TEXT_MOCK_INTERVIEW_ENABLED'); const actor = await requireJourneyAccess(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); await rateLimit(actor.userId, 'mock_read', 120); const session = await ownedSession(actor.userId, id);
  const questions = await db().prepare(`SELECT q.*,a.id AS answer_id,a.answer_text,a.version AS answer_version,f.structure_code,f.relevance_code,f.specificity_code,f.evidence_quality_code,f.evidence_quote,f.summary_text,f.strengths_json,f.improvements_json FROM mock_interview_questions q LEFT JOIN mock_interview_answers a ON a.question_id=q.id AND a.user_id=? LEFT JOIN mock_interview_feedback f ON f.answer_id=a.id WHERE q.session_id=? ORDER BY q.position`).bind(actor.userId, id).all<Row>();
  const items = questions.results.map((row) => ({ question: { id: row.id, position: Number(row.position), promptText: row.prompt_text, kind: row.question_kind || (Number(row.position) === 0 ? 'opening' : 'planned'), parentQuestionId: row.parent_question_id || null }, answer: row.answer_id ? { id: row.answer_id, answerText: row.answer_text, version: Number(row.answer_version) } : null, feedback: row.answer_id ? { structureCode: row.structure_code, relevanceCode: row.relevance_code, specificityCode: row.specificity_code, evidenceQualityCode: row.evidence_quality_code, evidenceQuote: row.evidence_quote, summary: row.summary_text || null, strengths: row.strengths_json ? JSON.parse(String(row.strengths_json)) : [], improvements: row.improvements_json ? JSON.parse(String(row.improvements_json)) : [] } : null }));
  const answered = items.filter((item) => item.answer);
  const current = Number(session.current_question);
  const summary = session.status === 'completed' ? buildInterviewSummary(answered.map((item) => item.feedback).filter(Boolean) as Array<NonNullable<(typeof items)[number]['feedback']>>) : null;
  return { $etag: etag(Number(session.version)), session: sessionDto(session), current: items[current] || null, answered, questions: items, summary };
}
async function mockMutation(request: Request, actor: JourneyActor, id: string, operation: string, payload: unknown, statements: (session: Row, at: string, response: Row) => ReturnType<JourneyDb['prepare']>[], response: (session: Row) => Row): Promise<Row> {
  const key = requestKey(request); const requestHash = await hash({ operation, id, payload }); const previous = await replay('mock_interview_jobs', actor.userId, key, operation, requestHash); if (previous) return previous; const row = await ownedSession(actor.userId, id); if (parseEtag(request) !== Number(row.version)) fail('VERSION_CONFLICT', 409); const result = response(row); const at = now();
  try {
    await batch([...statements(row, at, result), assertPreviousChange(), jobStatement('mock_interview_jobs', 'session_id', id, actor.userId, key, operation, requestHash, result, at)]);
  } catch (error) {
    const racedReplay = await replay('mock_interview_jobs', actor.userId, key, operation, requestHash);
    if (racedReplay) return racedReplay;
    if (error instanceof JourneyError) throw error;
    if (error instanceof Error && error.message.includes('integer overflow')) fail('VERSION_CONFLICT', 409);
    throw error;
  }
  return result;
}
export async function answerMockInterview(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'TEXT_MOCK_INTERVIEW_ENABLED');
  const body = await journeyJson(request);
  const parsed = strictObject(body, ['questionId', 'answerText', 'advance'], ['questionId', 'answerText']);
  if (parsed.advance !== undefined && typeof parsed.advance !== 'boolean') fail('JSON_REQUIRED', 422);
  const answerText = text(parsed.answerText, 6000);
  const questionId = resource(parsed.questionId) as string;
  const advance = parsed.advance === true;
  return mockMutation(request, actor, id, 'answer', { questionId, answerText, advance }, (session, at) => {
    if (session.status !== 'active') fail('INVALID_STATE_TRANSITION', 409);
    const position = Number(session.current_question);
    const last = position === Number(session.question_count) - 1;
    const turn = buildInterviewTurn(answerText, '', String(session.career_title));
    const answerId = `mock_answer_${questionId}`;
    const statements = [
      db().prepare(`INSERT INTO mock_interview_answers (id,session_id,question_id,user_id,answer_text,version,created_at,updated_at) SELECT ?,?,?,?,?,1,?,? WHERE EXISTS (SELECT 1 FROM mock_interview_questions WHERE id=? AND session_id=? AND position=?) ON CONFLICT(user_id,question_id) DO UPDATE SET answer_text=excluded.answer_text,version=mock_interview_answers.version+1,updated_at=excluded.updated_at`).bind(answerId, id, questionId, String(session.user_id), answerText, at, at, questionId, id, position),
      assertPreviousChange(),
      db().prepare(`INSERT INTO mock_interview_feedback (id,answer_id,structure_code,relevance_code,specificity_code,evidence_quality_code,evidence_quote,created_at,summary_text,strengths_json,improvements_json) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(answer_id) DO UPDATE SET structure_code=excluded.structure_code,relevance_code=excluded.relevance_code,specificity_code=excluded.specificity_code,evidence_quality_code=excluded.evidence_quality_code,evidence_quote=excluded.evidence_quote,created_at=excluded.created_at,summary_text=excluded.summary_text,strengths_json=excluded.strengths_json,improvements_json=excluded.improvements_json`).bind(`mock_feedback_${questionId}`, answerId, turn.feedback.structureCode, turn.feedback.relevanceCode, turn.feedback.specificityCode, turn.feedback.evidenceQualityCode, turn.feedback.evidenceQuote, at, turn.feedback.summary, JSON.stringify(turn.feedback.strengths), JSON.stringify(turn.feedback.improvements)),
    ];
    if (advance && !last) {
      statements.push(db().prepare(`UPDATE mock_interview_questions SET prompt_text=?,question_kind='adaptive_follow_up',parent_question_id=? WHERE session_id=? AND position=?`).bind(turn.followUpPrompt, questionId, id, position + 1));
      statements.push(db().prepare("UPDATE mock_interview_sessions SET current_question=current_question+1,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND status='active' AND EXISTS (SELECT 1 FROM mock_interview_questions WHERE id=? AND session_id=? AND position=mock_interview_sessions.current_question)").bind(at, id, String(session.user_id), parseEtag(request), questionId, id));
    } else if (advance && last) {
      statements.push(db().prepare(`UPDATE mock_interview_sessions SET status='completed',completed_at=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND status='active' AND EXISTS (SELECT 1 FROM mock_interview_questions WHERE id=? AND session_id=? AND position=mock_interview_sessions.current_question)`).bind(at, at, id, String(session.user_id), parseEtag(request), questionId, id));
    } else {
      statements.push(db().prepare("UPDATE mock_interview_sessions SET version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND status='active' AND EXISTS (SELECT 1 FROM mock_interview_questions WHERE id=? AND session_id=? AND position=mock_interview_sessions.current_question)").bind(at, id, String(session.user_id), parseEtag(request), questionId, id));
    }
    return statements;
  }, (session) => {
    const position = Number(session.current_question);
    const last = position === Number(session.question_count) - 1;
    const turn = buildInterviewTurn(answerText, '', String(session.career_title));
    return { saved: true, advanced: advance && !last, completed: advance && last, currentQuestion: advance && !last ? position + 1 : position, feedback: turn.feedback, version: Number(session.version) + 1 };
  });
}
export async function advanceMockInterview(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); await journeyJson(request); return mockMutation(request, actor, id, 'next', {}, (session, at) => { if (session.status !== 'active' || Number(session.current_question) >= Number(session.question_count) - 1) fail('INVALID_STATE_TRANSITION', 409); const expected = parseEtag(request); return [db().prepare('UPDATE mock_interview_sessions SET current_question=current_question+1,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND EXISTS (SELECT 1 FROM mock_interview_answers WHERE session_id=? AND user_id=? AND question_id=(SELECT id FROM mock_interview_questions WHERE session_id=? AND position=?))').bind(at, id, String(session.user_id), expected, id, String(session.user_id), id, Number(session.current_question))]; }, (session) => ({ advanced: true, currentQuestion: Number(session.current_question) + 1, version: Number(session.version) + 1 }));
}
export async function completeMockInterview(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); await journeyJson(request); return mockMutation(request, actor, id, 'complete', {}, (session, at) => { if (session.status !== 'active' || Number(session.current_question) !== Number(session.question_count) - 1) fail('INVALID_STATE_TRANSITION', 409); const expected = parseEtag(request); return [db().prepare(`UPDATE mock_interview_sessions SET status='completed',completed_at=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=? AND (SELECT COUNT(DISTINCT question_id) FROM mock_interview_answers WHERE session_id=? AND user_id=?)=?`).bind(at, at, id, String(session.user_id), expected, id, String(session.user_id), Number(session.question_count))]; }, (session) => ({ completed: true, version: Number(session.version) + 1 }));
}
export async function transitionMockInterview(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); const body = await journeyJson(request); const action = text(strictObject(body, ['action'], ['action']).action, 16) as MockAction;
  return mockMutation(request, actor, id, `transition:${action}`, { action }, (session, at) => { const status = nextInterviewStatus(session.status as MockStatus, action); const expected = parseEtag(request); return [db().prepare('UPDATE mock_interview_sessions SET status=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?').bind(status, at, id, String(session.user_id), expected)]; }, (session) => ({ status: nextInterviewStatus(session.status as MockStatus, action), version: Number(session.version) + 1 }));
}
export async function deleteMockInterview(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'TEXT_MOCK_INTERVIEW_ENABLED'); await journeyJson(request); return mockMutation(request, actor, id, 'delete', {}, (session, at) => [db().prepare(`UPDATE mock_interview_sessions SET status='deletion_requested',delete_at=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?`).bind(at, at, id, String(session.user_id), parseEtag(request))], (session) => ({ deleted: true, version: Number(session.version) + 1 }));
}

export async function listNegotiationCases(request: Request): Promise<Row> {
  requireFlag('NEGOTIATION_PLANNER_ENABLED'); const actor = await requireJourneyAccess(request, 'NEGOTIATION_PLANNER_ENABLED'); await rateLimit(actor.userId, 'negotiation_list', 120); const rows = await db().prepare(`SELECT * FROM negotiation_cases WHERE user_id=? AND status NOT IN ('deletion_requested','deleted') AND delete_at>? ORDER BY updated_at DESC LIMIT 100`).bind(actor.userId, now()).all<Row>(); return { cases: rows.results.map(caseDto) };
}
export async function createNegotiationCase(request: Request): Promise<Row> {
  requireFlag('NEGOTIATION_PLANNER_ENABLED'); const actor = await requireJourneyAccess(request, 'NEGOTIATION_PLANNER_ENABLED'); if (typeof actor.csrfToken === 'string') assertCsrf(request, actor.csrfToken); const key = requestKey(request); const input = validateCreateNegotiationInput(await journeyJson(request)); const requestHash = await hash({ operation: 'create', input }); const previous = await replay('negotiation_generation_jobs', actor.userId, key, 'create', requestHash); if (previous) return previous; await rateLimit(actor.userId, 'negotiation_create', 20);
  const id = makeId('negotiation_case'); const at = now(); const scenarios = buildNegotiationScenarios(input); const scripts = buildNegotiationScripts(input, scenarios); const response: Row = { case: { id, caseName: input.caseName, role: input.role, level: input.level, location: input.location, currency: input.currency, payPeriod: input.payPeriod, status: 'active', version: 1 } };
  const components = [{ type: 'base', amount: input.baseMinor, note: '' }, ...(input.bonusMinor === null ? [] : [{ type: 'bonus', amount: input.bonusMinor, note: '' }]), ...(input.equityNote ? [{ type: 'equity', amount: null, note: input.equityNote }] : []), ...(input.benefitsNote ? [{ type: 'benefits', amount: null, note: input.benefitsNote }] : [])];
  await batch([db().prepare(`INSERT INTO negotiation_cases (id,user_id,target_id,currency,pay_period,role_title,location,status,version,created_at,updated_at,delete_at,case_name,level) VALUES (?,?,NULL,?,?,?,?, 'active',1,?,?,?,?,?)`).bind(id, actor.userId, input.currency, input.payPeriod, input.role, input.location || null, at, at, new Date(Date.now() + 30 * DAY).toISOString(), input.caseName, input.level), ...components.map((item) => db().prepare('INSERT INTO negotiation_offer_components (id,case_id,user_id,component_type,amount_minor,currency,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(makeId('neg_component'), id, actor.userId, item.type, item.amount, input.currency, item.note || null, at, at)), db().prepare('INSERT INTO negotiation_priorities (id,case_id,user_id,label,rank,ideal_minor,minimum_minor,currency,created_at,updated_at) VALUES (?,?,?,?,1,?,?,?,?,?)').bind(makeId('neg_priority'), id, actor.userId, 'Compensation range', input.idealMinor, input.minimumMinor, input.currency, at, at), ...(input.nonCompensationPriorities ? [db().prepare('INSERT INTO negotiation_priorities (id,case_id,user_id,label,rank,ideal_minor,minimum_minor,currency,created_at,updated_at) VALUES (?,?,?,?,2,NULL,NULL,?,?,?)').bind(makeId('neg_priority'), id, actor.userId, input.nonCompensationPriorities, input.currency, at, at)] : []), ...scenarios.map((item) => db().prepare('INSERT INTO negotiation_scenarios (id,case_id,user_id,scenario_type,content_json,created_at,updated_at,version) VALUES (?,?,?,?,?,?,?,1)').bind(makeId('neg_scenario'), id, actor.userId, item.scenarioType, JSON.stringify(item.content), at, at)), ...scripts.map((item) => db().prepare('INSERT INTO negotiation_scripts (id,case_id,user_id,channel,script_text,user_editable,created_at,updated_at,version) VALUES (?,?,?,?,?,1,?,?,1)').bind(makeId('neg_script'), id, actor.userId, item.channel, item.scriptText, at, at)), jobStatement('negotiation_generation_jobs', 'case_id', id, actor.userId, key, 'create', requestHash, response, at)]); return response;
}
export async function getNegotiationCase(request: Request, id: string): Promise<Row> {
  requireFlag('NEGOTIATION_PLANNER_ENABLED'); const actor = await requireJourneyAccess(request, 'NEGOTIATION_PLANNER_ENABLED'); await rateLimit(actor.userId, 'negotiation_read', 120); const row = await ownedCase(actor.userId, id); const [components, priorities, scenarios, scripts] = await Promise.all([db().prepare('SELECT * FROM negotiation_offer_components WHERE case_id=? AND user_id=? ORDER BY created_at').bind(id, actor.userId).all<Row>(), db().prepare('SELECT * FROM negotiation_priorities WHERE case_id=? AND user_id=? ORDER BY rank').bind(id, actor.userId).all<Row>(), db().prepare('SELECT * FROM negotiation_scenarios WHERE case_id=? AND user_id=? ORDER BY scenario_type').bind(id, actor.userId).all<Row>(), db().prepare('SELECT * FROM negotiation_scripts WHERE case_id=? AND user_id=? ORDER BY channel').bind(id, actor.userId).all<Row>()]);
  return { $etag: etag(Number(row.version)), case: caseDto(row), components: components.results.map((item) => ({ id: item.id, componentType: item.component_type, amountMinor: item.amount_minor, currency: item.currency, note: item.note })), priorities: priorities.results.map((item) => ({ id: item.id, label: item.label, rank: Number(item.rank), idealMinor: item.ideal_minor, minimumMinor: item.minimum_minor, currency: item.currency })), scenarios: scenarios.results.map((item) => ({ id: item.id, scenarioType: item.scenario_type, content: JSON.parse(String(item.content_json)) })), scripts: scripts.results.map((item) => ({ id: item.id, channel: item.channel, scriptText: item.script_text, userEditable: Boolean(item.user_editable), version: Number(item.version) })) };
}
async function negotiationMutation(request: Request, actor: JourneyActor, id: string, operation: string, payload: unknown, statements: (row: Row, at: string, response: Row) => ReturnType<JourneyDb['prepare']>[], response: (row: Row) => Row | Promise<Row>): Promise<Row> {
  const key = requestKey(request); const requestHash = await hash({ operation, id, payload }); const previous = await replay('negotiation_generation_jobs', actor.userId, key, operation, requestHash); if (previous) return previous; const row = await ownedCase(actor.userId, id); if (parseEtag(request) !== Number(row.version)) fail('VERSION_CONFLICT', 409); const result = await response(row); const at = now();
  try { await batch([...statements(row, at, result), assertPreviousChange(), jobStatement('negotiation_generation_jobs', 'case_id', id, actor.userId, key, operation, requestHash, result, at)]); } catch (error) { if (error instanceof JourneyError) throw error; if (error instanceof Error && error.message.includes('integer overflow')) fail('VERSION_CONFLICT', 409); throw error; }
  return result;
}
export async function patchNegotiationCase(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'NEGOTIATION_PLANNER_ENABLED'); const body = await journeyJson(request); const parsed = strictObject(body, ['caseName', 'level', 'location']); const update = { caseName: parsed.caseName === undefined ? undefined : text(parsed.caseName, 160), level: parsed.level === undefined ? undefined : text(parsed.level, 80, false), location: parsed.location === undefined ? undefined : text(parsed.location, 120, false) };
  return negotiationMutation(request, actor, id, 'patch', update, (row, at) => [db().prepare('UPDATE negotiation_cases SET case_name=?,level=?,location=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?').bind(update.caseName ?? row.case_name, update.level ?? row.level, update.location ?? row.location, at, id, String(row.user_id), parseEtag(request))], (row) => ({ updated: true, version: Number(row.version) + 1 }));
}
export async function regenerateNegotiationScenarios(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'NEGOTIATION_PLANNER_ENABLED'); await journeyJson(request); return negotiationMutation(request, actor, id, 'scenarios', {}, (row, at, response) => { const scenarios = response.scenarios as unknown as NegotiationScenario[]; return [db().prepare('DELETE FROM negotiation_scenarios WHERE case_id=? AND user_id=?').bind(id, String(row.user_id)), ...scenarios.map((item) => db().prepare('INSERT INTO negotiation_scenarios (id,case_id,user_id,scenario_type,content_json,created_at,updated_at,version) VALUES (?,?,?,?,?,?,?,1)').bind(makeId('neg_scenario'), id, String(row.user_id), item.scenarioType, JSON.stringify(item.content), at, at)), db().prepare('UPDATE negotiation_cases SET version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?').bind(at, id, String(row.user_id), parseEtag(request))]; }, async (row) => {
    const priority = await db().prepare('SELECT ideal_minor,minimum_minor,currency FROM negotiation_priorities WHERE case_id=? AND user_id=? AND rank=1 LIMIT 1').bind(id, String(row.user_id)).first<Row>();
    const base = await db().prepare("SELECT amount_minor FROM negotiation_offer_components WHERE case_id=? AND user_id=? AND component_type='base' LIMIT 1").bind(id, String(row.user_id)).first<Row>();
    const nonCompensation = await db().prepare('SELECT label FROM negotiation_priorities WHERE case_id=? AND user_id=? AND rank=2 LIMIT 1').bind(id, String(row.user_id)).first<Row>();
    if (!priority) fail('RESOURCE_NOT_FOUND', 404);
    const input: NegotiationInput = { caseName: String(row.case_name), role: String(row.role_title), level: String(row.level || ''), location: String(row.location || ''), currency: String(priority.currency || row.currency), payPeriod: row.pay_period as NegotiationInput['payPeriod'], baseMinor: Number(base?.amount_minor || 0), bonusMinor: null, equityNote: '', benefitsNote: '', idealMinor: Number(priority.ideal_minor), minimumMinor: Number(priority.minimum_minor), nonCompensationPriorities: String(nonCompensation?.label || '') };
    return { generated: true, version: Number(row.version) + 1, scenarios: buildNegotiationScenarios(input) };
  });
}
export async function saveNegotiationScripts(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'NEGOTIATION_PLANNER_ENABLED'); const body = await journeyJson(request); const parsed = strictObject(body, ['scripts'], ['scripts']); if (!Array.isArray(parsed.scripts) || parsed.scripts.length < 1 || parsed.scripts.length > 4) fail('JSON_REQUIRED', 422); const scripts = parsed.scripts.map((item) => { const row = strictObject(item, ['id', 'scriptText'], ['id', 'scriptText']); return { id: resource(row.id) as string, scriptText: text(row.scriptText, 6000) }; });
  return negotiationMutation(request, actor, id, 'scripts', scripts, (row, at) => [...scripts.map((item) => db().prepare('UPDATE negotiation_scripts SET script_text=?,version=version+1,updated_at=? WHERE id=? AND case_id=? AND user_id=?').bind(item.scriptText, at, item.id, id, String(row.user_id))), db().prepare('UPDATE negotiation_cases SET version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?').bind(at, id, String(row.user_id), parseEtag(request))], (async (row) => { if (new Set(scripts.map((item) => item.id)).size !== scripts.length) fail('JSON_REQUIRED', 422); const placeholders = scripts.map(() => '?').join(','); const found = await db().prepare(`SELECT COUNT(*) AS count FROM negotiation_scripts WHERE case_id=? AND user_id=? AND id IN (${placeholders})`).bind(id, String(row.user_id), ...scripts.map((item) => item.id)).first<Row>(); if (Number(found?.count) !== scripts.length) fail('RESOURCE_NOT_FOUND', 404); return { saved: true, version: Number(row.version) + 1 }; }));
}
export async function deleteNegotiationCase(request: Request, id: string): Promise<Row> {
  const actor = await authorizeWrite(request, 'NEGOTIATION_PLANNER_ENABLED'); await journeyJson(request); return negotiationMutation(request, actor, id, 'delete', {}, (row, at) => [db().prepare(`UPDATE negotiation_cases SET status='deletion_requested',delete_at=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND version=?`).bind(at, at, id, String(row.user_id), parseEtag(request))], (row) => ({ deleted: true, version: Number(row.version) + 1 }));
}
