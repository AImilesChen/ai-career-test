import { env } from '@/lib/server/env';
import { createFeedbackSubmission, validateFeedbackInput } from '@/lib/server/feedback';
import { errorResponse, jsonResponse } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';
import { sendResendEmail } from '@/lib/server/resend-email';
import { generateId } from '@/lib/server/crypto';

const IDEMPOTENCY_KEY = /^[a-zA-Z0-9:_-]{16,128}$/;
const FEEDBACK_EMAIL = 'support@aicareertest.work';

export async function POST(request: Request): Promise<Response> {
  const limit = await checkRateLimit(rateLimitKey('feedback_submit', request), 5, 600);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }

  const validation = validateFeedbackInput(body);
  if (!validation.ok) return errorResponse(validation.message, 400, validation.code);

  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || '';
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return errorResponse('A valid Idempotency-Key header is required.', 400, 'invalid_idempotency_key');
  }

  const environment = env();
  try {
    const result = await createFeedbackSubmission(validation.value, idempotencyKey, {
      db: environment.DB,
      generateId: () => generateId('fb'),
      now: () => new Date().toISOString(),
      sendNotification: async (feedback) => sendResendEmail({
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
      }),
    });
    return jsonResponse({ id: result.id }, { status: result.replayed ? 200 : 201 });
  } catch {
    return errorResponse('Feedback could not be saved. Please try again.', 500, 'feedback_save_failed');
  }
}
