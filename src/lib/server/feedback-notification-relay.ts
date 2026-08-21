import type { FeedbackNotification } from './feedback';
import { sendResendEmail } from './resend-email';

const FEEDBACK_EMAIL = 'support@aicareertest.work';

type RelayEnv = {
  FEEDBACK_RELAY_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
};

function validFeedback(value: unknown): value is FeedbackNotification {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && /^fb_[a-z0-9]{16,64}$/i.test(item.id)
    && ['bug', 'suggestion', 'other'].includes(String(item.type))
    && typeof item.message === 'string' && item.message.length > 0 && item.message.length <= 2000
    && (item.email === null || typeof item.email === 'string')
    && typeof item.pagePath === 'string' && item.pagePath.startsWith('/') && item.pagePath.length <= 500
    && typeof item.browserCategory === 'string' && item.browserCategory.length <= 40
    && ['desktop', 'mobile', 'tablet', 'unknown'].includes(String(item.deviceCategory))
    && typeof item.createdAt === 'string';
}

export async function handleFeedbackNotificationRelay(request: Request, env: RelayEnv): Promise<Response> {
  const supplied = request.headers.get('X-Feedback-Relay-Secret') || '';
  if (!env.FEEDBACK_RELAY_SECRET || supplied !== env.FEEDBACK_RELAY_SECRET) return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const feedback = await request.json().catch(() => null);
  if (!validFeedback(feedback)) return Response.json({ error: 'invalid_feedback' }, { status: 400 });
  const sent = await sendResendEmail({
    apiKey: env.RESEND_API_KEY || '',
    from: env.RESEND_FROM || '',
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
  });
  return Response.json({ id: sent.id });
}
