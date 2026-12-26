import { DATA_VERSION } from './question-bank';
import type { Dimension, ScoringResult } from './questions';

export type SessionUser = { id: string; email: string; name?: string; image?: string };
export type Session = {
  user: SessionUser | null;
  access?: { resumeDirectionPack: 'required' | 'activation_required' | 'active' };
  capabilities?: {
    fullSiteAdmin: boolean;
    blog: {
      roles: Array<'editor' | 'publisher' | 'admin'>;
      canView: boolean;
      canEdit: boolean;
      canPublish: boolean;
      canManageAccess: boolean;
    };
  };
};
export type AssessmentResult = {
  reportAccess?: {
    access: 'free' | 'report' | 'resume';
    processing: boolean;
    upgradeUntil?: string;
    ready?: boolean;
  } | null;
  id: string;
  totals: Record<Dimension, number>;
  strongest: Dimension;
  matches: string[];
  scoring: ScoringResult;
  algorithmVersion: string;
  dataVersion: string;
  createdAt: string;
  status: 'complete';
};
export type AssessmentDraft = { id: string; answers: Record<number, number>; updatedAt: string };
export type ReportJob = {
  id: string;
  assessmentId: string;
  status: 'queued' | 'generating' | 'retry_wait' | 'ready' | 'failed' | 'failed_final';
  message?: string;
};
export type ReportDownload = { url: string; expiresAt: string };
export type WorkspaceCapabilityState = 'available' | 'empty' | 'needs_prerequisite' | 'in_progress' | 'quota_exhausted' | 'temporarily_unavailable' | 'expired' | 'refunded' | 'locked';
export type WorkspaceAccess = {
  careerPro?: boolean;
  atsReviewRequired?: boolean;
  atsRemaining?: { scans: number; tailoring: number; exports: number };
  access: 'active' | 'activation_required' | 'locked';
  product: 'resume_direction_pack' | 'career_report' | null;
  sourceOrderId: string | null; upgradeOrderId: string | null; assessmentId: string | null; activatedAt: string | null; expiresAt: string | null;
  capabilities: Record<string, { state: WorkspaceCapabilityState; prerequisite?: string; used?: number; limit?: number }>;
  reasonCode: string;
};

export type Order = {
  id: string;
  status: 'checkout_pending' | 'processing' | 'paid' | 'fulfilled' | 'failed' | 'refunded';
  entitlement: 'pending' | 'active' | 'revoked';
  plan: 'report' | 'resume' | 'report_to_resume_addon';
  assessmentId: string | null;
  growth?:
    | { state: 'ready_to_activate'; allowanceDays: 90 }
    | { state: 'active'; allowanceDays: 90; expiresLocalDate: string; planId: string };
};

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type ErrorPayload = { code?: string; message?: string; error?: { code?: string; message?: string } };

export class ApiConfigurationError extends Error {
  code = 'api_not_configured';
  constructor() {
    super('The secure service is not configured yet. Please try again later.');
    this.name = 'ApiConfigurationError';
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function normalizeBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function requireBase(baseUrl: string): string {
  const base = normalizeBase(baseUrl);
  if (!base) throw new ApiConfigurationError();
  return base;
}

async function parseError(response: Response): Promise<ApiError> {
  let body: ErrorPayload = {};
  try {
    body = (await response.json()) as ErrorPayload;
  } catch {
    // The HTTP status still provides a stable failure state.
  }
  return new ApiError(
    body.error?.message || body.message || 'The secure service could not complete this request.',
    response.status,
    body.error?.code || body.code || 'request_failed',
  );
}

function assertObject(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new ApiError('The service returned an invalid response.', 502, 'invalid_response');
  }
}

function assertString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !value) {
    throw new ApiError(`The service response is missing ${field}.`, 502, 'invalid_response');
  }
}

export function buildGoogleAuthUrl(baseUrl: string, returnTo: string): string {
  const base = requireBase(baseUrl);
  const url = new URL(`${base}/v1/auth/google/start`);
  url.searchParams.set('return_to', returnTo);
  return url.toString();
}

export function createApiClient(
  baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || '',
  fetcher: Fetch = fetch,
) {
  function resolveBase(): string {
    const configured = normalizeBase(baseUrl);
    if (configured) return configured;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    throw new ApiConfigurationError();
  }

  async function request(path: string, init?: RequestInit): Promise<unknown> {
    let base: string;
    try {
      base = requireBase(resolveBase());
    } catch (error) {
      if (error instanceof ApiConfigurationError) throw new ApiError('The secure service is not configured.', 0, 'network_error');
      throw error;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let response: Response;
    try {
      response = await fetcher(`${base}${path}`, {
        ...init,
        credentials: 'include',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...init?.headers,
        },
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'AbortError';
      throw new ApiError(
        timedOut ? 'The secure service timed out. Please try again.' : 'The secure service is unreachable. Check your connection and try again.',
        0,
        timedOut ? 'timeout' : 'network_error',
      );
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) throw await parseError(response);
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new ApiError('The service returned an invalid response.', 502, 'invalid_response');
    }
  }

  return {
    googleAuthUrl(returnTo: string) {
      return buildGoogleAuthUrl(resolveBase(), returnTo);
    },
    async getSession(): Promise<Session> {
      const value = await request('/v1/auth/session');
      assertObject(value);
      return value as Session;
    },
    async logout(): Promise<void> {
      await request('/v1/auth/session', { method: 'DELETE' });
    },
    async createAssessmentDraft(answers: Record<number, number>): Promise<AssessmentDraft> {
      const value = await request('/v1/assessment-drafts', {
        method: 'POST',
        body: JSON.stringify({ answers, dataVersion: DATA_VERSION }),
      });
      assertObject(value);
      assertString(value.id, 'draft id');
      return value as AssessmentDraft;
    },
    async updateAssessmentDraft(id: string, answers: Record<number, number>): Promise<AssessmentDraft> {
      const value = await request(`/v1/assessment-drafts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ answers, dataVersion: DATA_VERSION }),
      });
      assertObject(value);
      assertString(value.id, 'draft id');
      return value as AssessmentDraft;
    },
    async submitAssessment(
      answers: Record<number, number>,
      options: { draftId?: string; idempotencyKey?: string } = {},
    ): Promise<{ id: string }> {
      const value = await request('/v1/assessments', {
        method: 'POST',
        body: JSON.stringify({ answers, draftId: options.draftId, dataVersion: DATA_VERSION }),
        headers: options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : undefined,
      });
      assertObject(value);
      assertString(value.id, 'assessment id');
      return { id: value.id };
    },
    async getAssessment(id: string): Promise<AssessmentResult> {
      const value = await request(`/v1/assessments/${encodeURIComponent(id)}`);
      assertObject(value);
      return value as AssessmentResult;
    },
    async createCheckout(plan: 'report' | 'resume' | 'report_to_resume_addon', assessmentId: string, originalOrderId?: string, idempotencyKey = crypto.randomUUID()): Promise<{ url: string }> {
      if (!assessmentId) throw new ApiError('Assessment ID is required for checkout.', 400, 'assessment_id_required');
      const value = await request('/v1/checkout/sessions', {
        method: 'POST',
        body: JSON.stringify({ plan, assessmentId, originalOrderId }),
        headers: { 'Idempotency-Key': idempotencyKey },
      });
      assertObject(value);
      if (typeof value.url !== 'string' || !value.url.startsWith('https://')) {
        throw new ApiError('The service returned an invalid checkout link.', 502, 'invalid_response');
      }
      return { url: value.url };
    },
    async getAddonEligibility(assessmentId: string, originalOrderId: string): Promise<{eligible:boolean;expiresAt?:string;code?:string}> {
      const value = await request(`/v1/assessments/${encodeURIComponent(assessmentId)}/addon-eligibility?originalOrderId=${encodeURIComponent(originalOrderId)}`);
      assertObject(value);
      return value as {eligible:boolean;expiresAt?:string;code?:string};
    },
    async history(): Promise<import('./continuation').ResultHistory> {
      const body = await request('/v1/assessments', {cache: 'no-store'}) as import('./continuation').ResultHistory;
      if (!Array.isArray(body?.results)) throw new Error('Result history unavailable');
      return body;
    },
    async getWorkspaceAccess(): Promise<WorkspaceAccess> {
      const value = await request('/v1/workspace/access');
      assertObject(value);
      assertString(value.access, 'workspace access state');
      assertObject(value.capabilities);
      return value as WorkspaceAccess;
    },
    async startPaidReport(checkoutSessionId: string): Promise<void> {
      await request(`/v1/orders/by-checkout-session/${encodeURIComponent(checkoutSessionId)}`, { method: 'POST' });
    },
    async getOrderByCheckoutSession(checkoutSessionId: string): Promise<Order> {
      const value = await request(`/v1/orders/by-checkout-session/${encodeURIComponent(checkoutSessionId)}`);
      assertObject(value);
      assertString(value.id, 'order id');
      return value as Order;
    },
    async createReportJob(assessmentId: string): Promise<ReportJob> {
      const value = await request(`/v1/assessments/${encodeURIComponent(assessmentId)}/report-jobs`, { method: 'POST' });
      assertObject(value);
      assertString(value.id, 'report job id');
      return value as ReportJob;
    },
    async getReportJob(id: string): Promise<ReportJob> {
      const value = await request(`/v1/report-jobs/${encodeURIComponent(id)}`);
      assertObject(value);
      assertString(value.id, 'report job id');
      return value as ReportJob;
    },
    async retryReportJob(id: string): Promise<ReportJob> {
      const value = await request(`/v1/report-jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
      assertObject(value);
      assertString(value.id, 'report job id');
      return value as ReportJob;
    },
    async getReportDownload(id: string, purpose: 'download' | 'viewer' = 'download'): Promise<ReportDownload> {
      const value = await request(`/v1/assessments/${encodeURIComponent(id)}/report${purpose === 'viewer' ? '?purpose=viewer' : ''}`);
      assertObject(value);
      if (typeof value.url !== 'string' || !value.url.startsWith('https://')) {
        throw new ApiError('The report link is invalid or expired.', 502, 'invalid_response');
      }
      assertString(value.expiresAt, 'report expiry');
      return value as ReportDownload;
    },
    async resendReport(id: string): Promise<void> {
      await request(`/v1/assessments/${encodeURIComponent(id)}/report/resend`, { method: 'POST' });
    },
  };
}

export const api = createApiClient();
