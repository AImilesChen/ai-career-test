import { handleFeedbackRequest } from './src/lib/server/feedback-route';
import type { FeedbackNotification } from './src/lib/server/feedback';

type FeedbackWorkerEnv = Parameters<typeof handleFeedbackRequest>[1] & {
  EMAIL_SERVICE: { fetch(request: Request): Promise<Response> };
  FEEDBACK_RELAY_SECRET: string;
};

const worker = {
  fetch(request: Request, env: FeedbackWorkerEnv) {
    return handleFeedbackRequest(request, env, async (feedback: FeedbackNotification) => {
      const response = await env.EMAIL_SERVICE.fetch(new Request('https://internal/_feedback/notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Feedback-Relay-Secret': env.FEEDBACK_RELAY_SECRET,
        },
        body: JSON.stringify(feedback),
      }));
      const payload = await response.json().catch(() => null) as { id?: unknown } | null;
      if (!response.ok || typeof payload?.id !== 'string' || !payload.id) throw new Error('feedback_notification_relay_failed');
      return { id: payload.id };
    });
  },
};

export default worker;
