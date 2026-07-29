export const JOURNEY_FLAGS = [
  'CAREER_CATALOG_PUBLIC_ENABLED',
  'INTERVIEW_CATALOG_PUBLIC_ENABLED',
  'PRIVATE_INTERVIEW_PRACTICE_ENABLED',
  'RESUME_BUILDER_V2_ENABLED',
  'COVER_LETTER_BUILDER_ENABLED',
  'TEXT_MOCK_INTERVIEW_ENABLED',
  'NEGOTIATION_PLANNER_ENABLED',
  'JOURNEY_TASK_LINKS_ENABLED',
] as const;

export type JourneyFlag = (typeof JOURNEY_FLAGS)[number];
export type JourneyErrorCode =
  | 'FEATURE_DISABLED' | 'CONTENT_NOT_READY' | 'AUTH_REQUIRED' | 'FEATURE_NOT_INCLUDED' | 'ACTIVE_PLAN_REQUIRED'
  | 'RESOURCE_NOT_FOUND' | 'CSRF_REJECTED' | 'JSON_REQUIRED' | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_CONFLICT' | 'INVALID_INPUT' | 'EVIDENCE_REQUIRED' | 'EXPORT_UNAVAILABLE' | 'RESOURCE_DELETED'
  | 'INVALID_CURRENCY' | 'INVALID_MINOR_UNITS' | 'INVALID_LINK' | 'INVALID_LINK_LABEL'
  | 'SENSITIVE_AUDIT_FIELD' | 'VERSION_CONFLICT' | 'INVALID_STATE_TRANSITION';

export class JourneyError extends Error {
  constructor(public code: JourneyErrorCode, public status: number, message: string = code) {
    super(message);
    this.name = 'JourneyError';
  }
}

function fail(code: JourneyErrorCode, status: number): never { throw new JourneyError(code, status); }

export function featureEnabled(values: Partial<Record<JourneyFlag, string | undefined>> | undefined, flag: JourneyFlag): boolean {
  const value = values?.[flag];
  return value === 'true' || value === '1';
}

export interface JourneyAccessInput { flag: boolean; userId: string | null; direct: boolean; planDays: 0 | 30 | 90 }
export type JourneyAccess = { allowed: boolean; code: 'ALLOWED' | 'FEATURE_DISABLED' | 'AUTH_REQUIRED' | 'FEATURE_NOT_INCLUDED' | 'ACTIVE_PLAN_REQUIRED' };

export function journeyAccessPolicy(input: JourneyAccessInput): JourneyAccess {
  if (!input.flag) return { allowed: false, code: 'FEATURE_DISABLED' };
  if (!input.userId) return { allowed: false, code: 'AUTH_REQUIRED' };
  if (!input.direct) return { allowed: false, code: 'FEATURE_NOT_INCLUDED' };
  if (input.planDays !== 30 && input.planDays !== 90) return { allowed: false, code: 'ACTIVE_PLAN_REQUIRED' };
  return { allowed: true, code: 'ALLOWED' };
}

export function assertOwner(ownerId: string, actorId: string): void {
  if (ownerId !== actorId) fail('RESOURCE_NOT_FOUND', 404);
}

const PRODUCTION_ORIGINS = new Set(['https://aicareertest.work', 'https://www.aicareertest.work']);

export function assertJourneyMutation(request: Request): string {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return '';
  const origin = request.headers.get('origin');
  const ownOrigin = new URL(request.url).origin;
  if (!origin || (origin !== ownOrigin && !PRODUCTION_ORIGINS.has(origin)) || request.headers.get('sec-fetch-site') === 'cross-site') fail('CSRF_REJECTED', 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) fail('JSON_REQUIRED', 415);
  const key = request.headers.get('idempotency-key')?.trim() || '';
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(key)) fail('IDEMPOTENCY_KEY_REQUIRED', 422);
  return key;
}

export function retentionDeadlines(at = new Date()): { privateDeleteAt: string; exportDeleteAt: string; downloadExpiresAt: string } {
  const after = (milliseconds: number) => new Date(at.getTime() + milliseconds).toISOString();
  return {
    privateDeleteAt: after(30 * 86_400_000),
    exportDeleteAt: after(7 * 86_400_000),
    downloadExpiresAt: after(15 * 60_000),
  };
}

export function normalizeMoney(currency: string, minorUnits: number): { currency: string; minorUnits: number } {
  const normalized = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) fail('INVALID_CURRENCY', 422);
  if (!Number.isSafeInteger(minorUnits)) fail('INVALID_MINOR_UNITS', 422);
  return { currency: normalized, minorUnits };
}

const SOURCE_TYPES = new Set(['practice', 'resume', 'cover_letter', 'mock_interview', 'negotiation']);
export interface JourneyLinkInput { sourceType: string; sourceId: string; growthPlanId: string; growthActionId: string; label: string }
export function validateJourneyLink(input: JourneyLinkInput): JourneyLinkInput {
  if (!SOURCE_TYPES.has(input.sourceType) || !input.sourceId || !input.growthPlanId || !input.growthActionId) fail('INVALID_LINK', 422);
  const label = input.label.trim();
  if (!label || label.length > 120) fail('INVALID_LINK_LABEL', 422);
  return { ...input, label };
}

export interface JourneyAuditEvent { resourceId: string; event: string; status: string; latencyMs?: number; hash?: string }
const AUDIT_FIELDS = new Set(['resourceId', 'event', 'status', 'latencyMs', 'hash']);
export function safeAuditEvent(input: JourneyAuditEvent): JourneyAuditEvent {
  if (Object.keys(input).some((key) => !AUDIT_FIELDS.has(key))) fail('SENSITIVE_AUDIT_FIELD', 422);
  return { ...input };
}
