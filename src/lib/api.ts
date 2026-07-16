import type { Dimension, ScoringResult } from './questions';

export type SessionUser = { id: string; email: string; name?: string; image?: string };
export type Session = { user: SessionUser | null };
export type AssessmentResult = {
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
  orderId: string | null;
  plan: 'report' | 'resume' | null;
  reportVersion: string;
  status: 'queued' | 'generating' | 'ready' | 'failed';
  deliveryStatus: 'pending' | 'sent' | 'failed';
  deliveryError?: string | null;
  message?: string;
};
export type ReportDownload = { url: string; expiresAt: string };
export type ReportEntitlement = { entitled: boolean; plan?: 'report' | 'resume' };
export type Order = {
  id: string;
  status: 'checkout_pending' | 'processing' | 'paid' | 'fulfilled' | 'failed' | 'refunded';
  entitlement: 'pending' | 'active' | 'revoked';
  plan: 'report' | 'resume';
  assessmentId: string | null;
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
  const error = body.error || body;
  return new ApiError(
    error.message || 'The secure service could not complete this request.',
    response.status,
    error.code || 'request_failed',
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
        body: JSON.stringify({ answers }),
      });
      assertObject(value);
      assertString(value.id, 'draft id');
      return value as AssessmentDraft;
    },
    async updateAssessmentDraft(id: string, answers: Record<number, number>): Promise<AssessmentDraft> {
      const value = await request(`/v1/assessment-drafts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ answers }),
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
        body: JSON.stringify({ answers, draftId: options.draftId }),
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
    async createCheckout(plan: 'report' | 'resume', assessmentId: string): Promise<{ url: string }> {
      if (!assessmentId) throw new ApiError('Assessment ID is required for checkout.', 400, 'assessment_id_required');
      const value = await request('/v1/checkout/sessions', {
        method: 'POST',
        body: JSON.stringify({ plan, assessmentId }),
      });
      assertObject(value);
      if (typeof value.url !== 'string' || !value.url.startsWith('https://')) {
        throw new ApiError('The service returned an invalid checkout link.', 502, 'invalid_response');
      }
      return { url: value.url };
    },
    async getOrderByCheckoutSession(checkoutSessionId: string): Promise<Order> {
      const value = await request(`/v1/orders/by-checkout-session/${encodeURIComponent(checkoutSessionId)}`);
      assertObject(value);
      assertString(value.id, 'order id');
      return value as Order;
    },
    async getReportEntitlement(assessmentId: string, checkoutSessionId?: string): Promise<ReportEntitlement> {
      const suffix = checkoutSessionId ? `?checkout_session_id=${encodeURIComponent(checkoutSessionId)}` : '';
      const value = await request(`/v1/assessments/${encodeURIComponent(assessmentId)}/entitlement${suffix}`);
      assertObject(value);
      if (typeof value.entitled !== 'boolean') throw new ApiError('The entitlement response is invalid.', 502, 'invalid_response');
      return value as ReportEntitlement;
    },
    async createReportJob(assessmentId: string, checkoutSessionId?: string): Promise<ReportJob> {
      const suffix = checkoutSessionId ? `?checkout_session_id=${encodeURIComponent(checkoutSessionId)}` : '';
      const value = await request(`/v1/assessments/${encodeURIComponent(assessmentId)}/report-jobs${suffix}`, { method: 'POST' });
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
    async getReportDownload(id: string, checkoutSessionId?: string): Promise<ReportDownload> {
      const suffix = checkoutSessionId ? `?checkout_session_id=${encodeURIComponent(checkoutSessionId)}` : '';
      const value = await request(`/v1/assessments/${encodeURIComponent(id)}/report${suffix}`);
      assertObject(value);
      if (typeof value.url !== 'string' || !value.url.startsWith('https://')) {
        throw new ApiError('The report link is invalid or expired.', 502, 'invalid_response');
      }
      assertString(value.expiresAt, 'report expiry');
      return value as ReportDownload;
    },
    async resendReport(id: string, checkoutSessionId?: string): Promise<void> {
      const suffix = checkoutSessionId ? `?checkout_session_id=${encodeURIComponent(checkoutSessionId)}` : '';
      await request(`/v1/assessments/${encodeURIComponent(id)}/report/resend${suffix}`, { method: 'POST' });
    },
  };
}

export const api = createApiClient();
