export interface ResendEmailRequest {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  text: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function senderAddress(value: string): string {
  return /^.+<([^<>]+)>$/.exec(value.trim())?.[1].trim() || value.trim();
}

function providerCode(value: unknown): string {
  if (!value || typeof value !== 'object') return 'unknown';
  const raw = (value as Record<string, unknown>).name ?? (value as Record<string, unknown>).code;
  return typeof raw === 'string' && /^[a-z0-9_]{1,64}$/i.test(raw) ? raw.toLowerCase() : 'unknown';
}

export async function sendResendEmail(
  request: ResendEmailRequest,
  fetcher: typeof fetch = fetch,
): Promise<{ id: string }> {
  if (!request.apiKey.trim()) throw new Error('resend_not_configured');
  if (!EMAIL.test(senderAddress(request.from))) throw new Error('resend_from_invalid');
  if (!EMAIL.test(request.to.trim())) throw new Error('recipient_email_invalid');

  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${request.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: request.from,
      to: [request.to],
      subject: request.subject,
      text: request.text,
    }),
  });

  let payload: unknown = null;
  try { payload = await response.json(); } catch { /* provider can return an empty/non-JSON error */ }
  if (!response.ok) throw new Error(`resend_failed_${response.status}_${providerCode(payload)}`);
  const id = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).id : null;
  if (typeof id !== 'string' || !id) throw new Error('resend_invalid_success_response');
  return { id };
}
