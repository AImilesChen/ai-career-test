import { createFeedbackSubmission, validateFeedbackInput, type FeedbackDatabase, type FeedbackNotification } from './feedback';
import { sendResendEmail } from './resend-email';

const IDEMPOTENCY_KEY = /^[a-zA-Z0-9:_-]{16,128}$/;
const FEEDBACK_EMAIL = 'support@aicareertest.work';

type FeedbackRuntimeEnv = {
  DB: FeedbackDatabase;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
};

function response(message: string, status: number, code: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

async function feedbackRateAllowed(db: FeedbackDatabase, request: Request): Promise<boolean> {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  const key = `feedback_submit:${ip}`;
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / 600) * 600;
  const row = await db.prepare('SELECT count FROM rate_limits WHERE key = ? AND window_start = ?')
    .bind(key, windowStart)
    .first<{ count: number }>();
  if ((row?.count || 0) >= 5) return false;
  if (row) {
    await db.prepare('UPDATE rate_limits SET count = count + 1, updated_at = ? WHERE key = ? AND window_start = ?')
      .bind(now, key, windowStart)
      .run();
  } else {
    await db.prepare('INSERT INTO rate_limits (key, window_start, count, updated_at) VALUES (?, ?, 1, ?)')
      .bind(key, windowStart, now)
      .run();
  }
  return true;
}

export async function handleFeedbackRequest(
  request: Request,
  environment: FeedbackRuntimeEnv,
  notify?: (feedback: FeedbackNotification) => Promise<{ id: string }>,
): Promise<Response> {
  if (request.method !== 'POST') return response('Method not allowed.', 405, 'method_not_allowed');
  if (!await feedbackRateAllowed(environment.DB, request)) return response('Too many requests.', 429, 'rate_limited');

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response('Invalid JSON.', 400, 'invalid_request');
  }
  const validation = validateFeedbackInput(body);
  if (!validation.ok) return response(validation.message, 400, validation.code);

  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || '';
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return response('A valid Idempotency-Key header is required.', 400, 'invalid_idempotency_key');
  }

  try {
    const result = await createFeedbackSubmission(validation.value, idempotencyKey, {
      db: environment.DB,
      generateId: () => `fb_${crypto.randomUUID().replaceAll('-', '')}`,
      now: () => new Date().toISOString(),
      sendNotification: notify || (async (feedback) => sendResendEmail({
        apiKey: environment.RESEND_API_KEY || '',
        from: environment.RESEND_FROM || '',
        to: FEEDBACK_EMAIL,
        subject: `[AI Career Test Feedback] ${feedback.type.toUpperCase()}`,
        text: [
          `Feedback ID: ${feedback.id}`,
          `Type: ${feedback.type}`,
          `Submitted: ${feedback.createdAt}`,
          `Page: ${feedback.pagePath}`,
          `Browser: ${feedback.browserCategory}`,
          `Device: ${feedback.deviceCategory}`,
          `Reply email: ${feedback.email || 'Not provided'}`,
          '',
          feedback.message,
        ].join('\n'),
      })),
    });
    return Response.json({ id: result.id }, { status: result.replayed ? 200 : 201 });
  } catch {
    return response('Feedback could not be saved. Please try again.', 500, 'feedback_save_failed');
  }
}
