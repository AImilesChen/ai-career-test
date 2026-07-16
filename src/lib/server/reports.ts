import { env } from './env';
import { generateId } from './crypto';

export type ReportJobStatus = 'queued' | 'generating' | 'ready' | 'failed';

export interface ReportJob {
  id: string;
  assessmentId: string;
  status: ReportJobStatus;
  message: string | null;
  r2Key: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function createReportJob(assessmentId: string): Promise<ReportJob> {
  const id = generateId('job');
  const now = new Date().toISOString();
  await env().DB.prepare(
    "INSERT INTO report_jobs (id, assessment_id, status, message, r2_key, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?, ?, ?)",
  )
    .bind(id, assessmentId, null, null, now, now)
    .run();
  return { id, assessmentId, status: 'queued', message: null, r2Key: null, createdAt: now, updatedAt: now };
}

export async function getReportJob(id: string): Promise<ReportJob | null> {
  const row = await env().DB.prepare('SELECT * FROM report_jobs WHERE id = ?').bind(id).first();
  if (!row) return null;
  return mapReportJob(row);
}

export async function getReportJobByAssessmentId(assessmentId: string): Promise<ReportJob | null> {
  const row = await env().DB.prepare('SELECT * FROM report_jobs WHERE assessment_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(assessmentId)
    .first();
  if (!row) return null;
  return mapReportJob(row);
}

export async function updateReportJobStatus(
  id: string,
  status: ReportJobStatus,
  message?: string,
  r2Key?: string,
): Promise<void> {
  const now = new Date().toISOString();
  await env().DB.prepare('UPDATE report_jobs SET status = ?, message = ?, r2_key = ?, updated_at = ? WHERE id = ?')
    .bind(status, message ?? null, r2Key ?? null, now, id)
    .run();
}

export async function retryReportJob(id: string): Promise<ReportJob | null> {
  const job = await getReportJob(id);
  if (!job) return null;
  if (job.status !== 'failed') return job;
  await updateReportJobStatus(id, 'queued', 'Retrying generation');
  return getReportJob(id);
}

export async function generateReportContent(assessmentId: string, assessmentData: unknown): Promise<{ r2Key: string; content: string }> {
  const e = env();
  if (!e.OPENAI_API_KEY) throw new Error('openai_not_configured');
  const model = e.OPENAI_MODEL || 'gpt-4o-mini';
  const prompt = buildReportPrompt(assessmentData);
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${e.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: 'You are a career psychology report writer.' }, { role: 'user', content: prompt }],
      max_tokens: 2500,
      temperature: 0.7,
    }),
  });
  if (!response.ok) {
    const err = await response.text().catch(() => 'unknown');
    throw new Error(`OpenAI report generation failed: ${response.status} ${err}`);
  }
  const data = (await response.json()) as { choices: { message: { content: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned empty content');
  const r2Key = `reports/${assessmentId}_${Date.now()}.pdf`;
  await env().REPORTS_BUCKET.put(r2Key, new TextEncoder().encode(content), {
    httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
    customMetadata: { assessmentId },
  });
  return { r2Key, content };
}

export function buildReportPrompt(assessmentData: unknown): string {
  return `Write a personalized AI career report based on the following assessment data. Include:
- Top 5 career matches with one-sentence fit explanations
- Personality, interests, values, and skills fit summary
- AI risk / AI leverage observations
- 30/60/90-day action roadmap
- Resume positioning and interview preparation themes
Keep it concise, supportive, and non-deterministic. Avoid claiming this is professional career advice.
Assessment data: ${JSON.stringify(assessmentData)}`;
}

export async function generateSignedReportDownload(assessmentId: string, r2Key: string): Promise<{ url: string; expiresAt: string }> {
  const e = env();
  const object = await e.REPORTS_BUCKET.get(r2Key);
  if (!object) throw new Error('report_not_found');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const token = await signDownloadToken(assessmentId, r2Key, e.SESSION_SECRET);
  const url = `${e.BASE_URL || ''}/v1/assessments/${assessmentId}/report?token=${encodeURIComponent(token)}`;
  return { url, expiresAt: expiresAt.toISOString() };
}

export async function signDownloadToken(assessmentId: string, r2Key: string, secret: string): Promise<string> {
  const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const payload = `${assessmentId}:${r2Key}:${expiresAt}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${payload}:${hex}`;
}

export async function verifyDownloadToken(token: string, secret: string): Promise<{ assessmentId: string; r2Key: string } | null> {
  const [assessmentId, r2Key, expiresAtStr, hex] = token.split(':');
  if (!assessmentId || !r2Key || !expiresAtStr || !hex) return null;
  if (Number(expiresAtStr) < Math.floor(Date.now() / 1000)) return null;
  const payload = `${assessmentId}:${r2Key}:${expiresAtStr}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (hex !== expectedHex) return null;
  return { assessmentId, r2Key };
}

function mapReportJob(row: unknown): ReportJob {
  const r = row as Record<string, unknown>;
  return {
    id: r.id as string,
    assessmentId: r.assessment_id as string,
    status: r.status as ReportJobStatus,
    message: (r.message as string | null) ?? null,
    r2Key: (r.r2_key as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export async function resendReportLink(assessmentId: string, r2Key: string, toEmail: string): Promise<void> {
  const e = env();
  if (!e.RESEND_API_KEY) throw new Error('resend_not_configured');
  if (!e.RESEND_FROM) throw new Error('resend_from_not_configured');
  const { url, expiresAt } = await generateSignedReportDownload(assessmentId, r2Key);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: e.RESEND_FROM,
      to: toEmail,
      subject: 'Your AI Career Test report link',
      text: `Here is your secure report link. It expires at ${expiresAt}.\n\n${url}\n\nIf you did not request this report, you can safely ignore this email.`,
    }),
  });
  if (!response.ok) {
    const err = await response.text().catch(() => 'unknown');
    throw new Error(`Resend failed: ${response.status} ${err}`);
  }
}

export { generateToken } from './crypto';
