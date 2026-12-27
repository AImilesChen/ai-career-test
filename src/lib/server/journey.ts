import { membership } from './career-access';
import { env } from './env';
import { requireSession, type Session } from './session';
import { getResumePackWorkspaceAccess, type WorkspaceAccessDb } from './workspace-access';
import {
  JOURNEY_FLAGS,
  JourneyError,
  assertJourneyMutation,
  featureEnabled,
  journeyAccessPolicy,
  type JourneyFlag,
} from '@/lib/journey-contract';

type Row = Record<string, unknown>;
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}
export interface JourneyDb { prepare(sql: string): Statement; batch?(statements: Statement[]): Promise<unknown[]> }

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Content-Type': 'application/json; charset=utf-8',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

export const JOURNEY_PRIVATE_TABLES = [
  'journey_targets', 'private_interview_practices', 'resume_projects_v2', 'builder_drafts', 'cover_letter_projects',
  'mock_interview_sessions', 'negotiation_cases', 'journey_task_links',
] as const;

export function journeyResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  let payload = body;
  const headers = { ...extraHeaders };
  if (body && typeof body === 'object' && !Array.isArray(body) && '$etag' in body) {
    const { $etag, ...rest } = body as Record<string, unknown>;
    if (typeof $etag === 'string') headers.ETag = $etag;
    payload = rest;
  }
  return new Response(JSON.stringify(payload), { status, headers: { ...PRIVATE_HEADERS, ...headers } });
}

export async function mapJourneyError(error: unknown): Promise<Response> {
  if (error instanceof JourneyError) return journeyResponse({ error: { code: error.code, message: error.code } }, error.status);
  if (error instanceof SyntaxError) return journeyResponse({ error: { code: 'INVALID_JSON', message: 'INVALID_JSON' } }, 400);
  return journeyResponse({ error: { code: 'JOURNEY_INTERNAL_ERROR', message: 'JOURNEY_INTERNAL_ERROR' } }, 500);
}

export async function journeyRoute(run: () => Promise<unknown>): Promise<Response> {
  try { return journeyResponse(await run()); } catch (error) { return mapJourneyError(error); }
}

export function publicJourneyEnabled(flag: JourneyFlag): boolean {
  if (!JOURNEY_FLAGS.includes(flag)) return false;
  return featureEnabled(env(), flag);
}

export type ResumeDirectionPackAccess = 'required' | 'activation_required' | 'active';

export async function getResumeDirectionPackAccess(
  db: JourneyDb,
  userId: string,
  at = new Date().toISOString(),
): Promise<{ state: ResumeDirectionPackAccess; direct: boolean; planDays: 0 | 30 | 90 }> {
  if(await membership(userId)) return { state:'active',direct:true,planDays:90 };
  const access = await getResumePackWorkspaceAccess(db as unknown as WorkspaceAccessDb, userId, new Date(at));
  const state: ResumeDirectionPackAccess = access.access === 'active' ? 'active' : access.access === 'activation_required' ? 'activation_required' : 'required';
  return { state, direct: state !== 'required', planDays: state === 'active' ? 90 : 0 };
}

export async function requireJourneyAccess(request: Request, flag: JourneyFlag): Promise<Session & { userId: string; planDays: 30 | 90 }> {
  if (!publicJourneyEnabled(flag)) throw new JourneyError('FEATURE_DISABLED', 404);
  const session = await requireSession(request);
  if (!session?.userId) throw new JourneyError('AUTH_REQUIRED', 401);
  const access = await getResumeDirectionPackAccess(env().DB as JourneyDb, session.userId);
  const decision = journeyAccessPolicy({ flag: true, userId: session.userId, direct: access.direct, planDays: access.planDays });
  if (!decision.allowed) throw new JourneyError(decision.code as 'FEATURE_NOT_INCLUDED' | 'ACTIVE_PLAN_REQUIRED', 403);
  return { ...session, userId: session.userId, planDays: access.planDays as 30 | 90 };
}

export async function journeyJson(request: Request, maxBytes = 32_768): Promise<Row> {
  assertJourneyMutation(request);
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw new JourneyError('JSON_REQUIRED', 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new JourneyError('JSON_REQUIRED', 413);
  const value = JSON.parse(text) as unknown;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new JourneyError('JSON_REQUIRED', 422);
  return value as Row;
}

export function privateRetentionStatements(db: Pick<JourneyDb, 'prepare'>, at: string): Statement[] {
  return [
    db.prepare('DELETE FROM journey_targets WHERE delete_at<=?').bind(at),
    db.prepare('DELETE FROM private_interview_practices WHERE delete_at<=?').bind(at),
    db.prepare('DELETE FROM resume_projects_v2 WHERE delete_at<=?').bind(at),
    db.prepare('DELETE FROM builder_drafts WHERE delete_at<=?').bind(at),
    db.prepare("DELETE FROM builder_edits WHERE (complete=0 OR source LIKE 'pro:%') AND created<unixepoch(?)-86400").bind(at),
    db.prepare('DELETE FROM cover_letter_projects WHERE delete_at<=?').bind(at),
    db.prepare('DELETE FROM mock_interview_sessions WHERE delete_at<=?').bind(at),
    db.prepare('DELETE FROM negotiation_cases WHERE delete_at<=?').bind(at),
    db.prepare("DELETE FROM journey_task_links WHERE deleted_at IS NOT NULL AND deleted_at<=?").bind(at),
  ];
}

export async function cleanupJourneyPrivateData(at = new Date().toISOString()): Promise<number> {
  const db = env().DB as JourneyDb;
  const statements = privateRetentionStatements(db, at);
  let changes = 0;
  for (const statement of statements) changes += Number((await statement.run()).meta?.changes || 0);
  return changes;
}
