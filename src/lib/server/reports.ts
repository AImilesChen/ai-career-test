import { env } from './env';
import { constantTimeEqual, generateId } from './crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { orderHasActiveEntitlement, type Plan } from './orders';

export type ReportJobStatus = 'queued' | 'generating' | 'ready' | 'failed';

export interface ReportJob {
  id: string;
  assessmentId: string;
  orderId: string | null;
  plan: Plan | null;
  reportVersion: string;
  status: ReportJobStatus;
  message: string | null;
  r2Key: string | null;
  deliveryStatus: 'pending' | 'sent' | 'failed';
  deliveryError: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function createReportJob(assessmentId: string, orderId: string, plan: Plan): Promise<ReportJob> {
  const id = generateId('job');
  const now = new Date().toISOString();
  await env().DB.prepare(
    "INSERT OR IGNORE INTO report_jobs (id, assessment_id, order_id, plan, report_version, status, message, r2_key, created_at, updated_at) VALUES (?, ?, ?, ?, 'v1', 'queued', ?, ?, ?, ?)",
  )
    .bind(id, assessmentId, orderId, plan, null, null, now, now)
    .run();
  const stored = await getReportJobByOrderId(orderId);
  if (!stored) throw new Error('report_job_create_failed');
  return stored;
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

export async function getReportJobByOrderId(orderId: string): Promise<ReportJob | null> {
  const row = await env().DB.prepare('SELECT * FROM report_jobs WHERE order_id = ? LIMIT 1').bind(orderId).first();
  return row ? mapReportJob(row) : null;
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

type DeliveryStatus = 'pending' | 'sent' | 'failed';
type DeliveryDb = {
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
};

export async function updateReportDeliveryStatus(
  id: string,
  status: DeliveryStatus,
  error: string | null = null,
  database: DeliveryDb = env().DB,
): Promise<void> {
  const now = new Date().toISOString();
  const deliveredAt = status === 'sent' ? now : null;
  await database.prepare(
    'UPDATE report_jobs SET delivery_status = ?, delivery_error = ?, delivered_at = ?, updated_at = ? WHERE id = ?',
  ).bind(status, error, deliveredAt, now, id).run();
}

export function emailDeliveryConfigured(environment: { RESEND_API_KEY?: string; RESEND_FROM?: string }): boolean {
  return Boolean(environment.RESEND_API_KEY && environment.RESEND_FROM);
}

type ReportAccessDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first(): Promise<Record<string, unknown> | null>;
      run(): Promise<unknown>;
    };
  };
};

type ReportAccessBucket = { delete(key: string): Promise<unknown> };

export async function revokeReportAccess(
  orderId: string,
  database: ReportAccessDb = env().DB,
  bucket: ReportAccessBucket = env().REPORTS_BUCKET,
): Promise<void> {
  const row = await database.prepare(
    'SELECT r2_key FROM report_jobs WHERE order_id = ? LIMIT 1',
  ).bind(orderId).first();
  const r2Key = typeof row?.r2_key === 'string' ? row.r2_key : null;
  await database.prepare(
    "UPDATE report_jobs SET r2_key = NULL, status = 'failed', message = 'Access revoked', updated_at = ? WHERE order_id = ?",
  ).bind(new Date().toISOString(), orderId).run();
  if (r2Key) await bucket.delete(r2Key);
}

export async function processReportJob(job: ReportJob): Promise<ReportJob> {
  if (!job.orderId || !(await orderHasActiveEntitlement(job.orderId))) throw new Error('report_entitlement_inactive');
  const claim = await env().DB.prepare(
    `UPDATE report_jobs SET status = 'generating', message = ?, updated_at = ?
     WHERE id = ? AND status IN ('queued', 'failed')`,
  ).bind('Generating report', new Date().toISOString(), job.id).run();
  if (Number(claim.meta?.changes || 0) === 0) {
    return (await getReportJob(job.id)) || job;
  }
  try {
    const assessmentRow = await env().DB.prepare(
      'SELECT totals, strongest, matches, result_json, algorithm_version, data_version FROM assessments WHERE id = ?',
    ).bind(job.assessmentId).first();
    if (!assessmentRow) throw new Error('assessment_not_found');
    if (!job.plan || !job.orderId) throw new Error('report_contract_missing');
    const { r2Key } = await generateReportContent(job, anonymousAssessmentData(assessmentRow));
    await updateReportJobStatus(job.id, 'ready', 'Report ready', r2Key);

    const environment = env();
    if (emailDeliveryConfigured(environment)) {
      const recipient = await environment.DB.prepare(
        `SELECT COALESCE(u.email, s.email) AS email
         FROM assessments a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN sessions s ON s.id = a.session_id
         WHERE a.id = ?`,
      ).bind(job.assessmentId).first();
      const email = typeof recipient?.email === 'string' ? recipient.email : null;
      if (!email) {
        await updateReportDeliveryStatus(job.id, 'failed', 'recipient_email_missing');
      } else {
        try {
          await resendReportLink(reportJobWithAsset(job, r2Key), email);
          await updateReportDeliveryStatus(job.id, 'sent');
        } catch (error) {
          const message = error instanceof Error ? error.message.slice(0, 500) : 'delivery_failed';
          await updateReportDeliveryStatus(job.id, 'failed', message);
        }
      }
    }
    return (await getReportJob(job.id))!;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'generation_failed';
    await updateReportJobStatus(job.id, 'failed', message);
    throw error;
  }
}


export function reportJobWithAsset(job: ReportJob, r2Key: string): ReportJob {
  return { ...job, status: 'ready', message: 'Report ready', r2Key };
}

export function isReportFullyDelivered(job: Pick<ReportJob, 'status' | 'deliveryStatus'>): boolean {
  return job.status === 'ready' && job.deliveryStatus === 'sent';
}

export async function retryReportJob(id: string): Promise<ReportJob | null> {
  const job = await getReportJob(id);
  if (!job || !job.orderId || !(await orderHasActiveEntitlement(job.orderId))) return null;
  if (job.status !== 'failed') return job;
  await updateReportJobStatus(id, 'queued', 'Retrying generation');
  return getReportJob(id);
}

export async function createReportPdf(content: string): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792];
  const margin = 54;
  const fontSize = 10.5;
  const lineHeight = 15;
  const maxWidth = pageSize[0] - margin * 2;
  let page = document.addPage(pageSize);
  let y = pageSize[1] - margin;

  const safe = content.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');
  const logicalLines = safe.split(/\r?\n/);
  for (const logicalLine of logicalLines) {
    const heading = /^#{1,3}\s+/.test(logicalLine);
    const text = logicalLine.replace(/^#{1,3}\s+/, '').trimEnd();
    const selectedFont = heading ? bold : font;
    const selectedSize = heading ? 14 : fontSize;
    const words = (text || ' ').split(/\s+/);
    let line = '';
    const lines: string[] = [];
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (selectedFont.widthOfTextAtSize(candidate, selectedSize) <= maxWidth) line = candidate;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    for (const outputLine of lines) {
      if (y < margin) {
        page = document.addPage(pageSize);
        y = pageSize[1] - margin;
      }
      page.drawText(outputLine, { x: margin, y, size: selectedSize, font: selectedFont, color: rgb(0.08, 0.1, 0.15) });
      y -= heading ? lineHeight + 5 : lineHeight;
    }
    if (!text) y -= lineHeight / 2;
  }
  document.setTitle('AI Career Test Report');
  document.setProducer('AI Career Test');
  return document.save();
}

export async function generateReportContent(job: ReportJob, assessmentData: unknown): Promise<{ r2Key: string; content: string }> {
  const e = env();
  if (!e.OPENAI_API_KEY) throw new Error('openai_not_configured');
  const model = e.OPENAI_MODEL || 'gpt-4o-mini';
  if (!job.plan || !job.orderId) throw new Error('report_contract_missing');
  const prompt = buildReportPrompt(assessmentData, job.plan);
  const apiBase = (e.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/chat/completions`, {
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
  if (!response.ok) throw new Error(`report_provider_failed_${response.status}`);
  const data = (await response.json()) as { choices: { message: { content: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned empty content');
  const r2Key = `reports/${job.orderId}_${job.plan}_${job.reportVersion}_${Date.now()}.pdf`;
  const pdf = await createReportPdf(content);
  await env().REPORTS_BUCKET.put(r2Key, pdf, {
    httpMetadata: { contentType: 'application/pdf' },
    customMetadata: { assessmentId: job.assessmentId, orderId: job.orderId, plan: job.plan, reportVersion: job.reportVersion },
  });
  return { r2Key, content };
}

export function anonymousAssessmentData(row: Record<string, unknown>) {
  const parse = (value: unknown) => {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return value; }
  };
  return {
    scoring: parse(row.result_json),
    algorithmVersion: row.algorithm_version,
    dataVersion: row.data_version,
    legacySummary: {
      totals: parse(row.totals),
      strongest: row.strongest,
      matches: parse(row.matches),
    },
  };
}

export function buildReportPrompt(assessmentData: unknown, plan: Plan = 'report'): string {
  const productRequirements = plan === 'resume'
    ? 'Create an ATS-ready resume direction pack. Include a target-role headline, professional summary, core skills, evidence-backed achievement bullet templates, keyword clusters, interview themes, and a 30-day application plan.'
    : 'Write a personalized AI career report. Include Top 5 career matches with fit explanations; personality, interests, values, and skills fit; AI risk and leverage observations; and a 30/60/90-day action roadmap.';
  return `${productRequirements}\nKeep it concise, supportive, and non-deterministic. Do not claim this is professional career advice. Label the product as ${plan === 'resume' ? 'Resume Direction Pack' : 'Full Career Report'}.\nAssessment data: ${JSON.stringify(assessmentData)}`;
}

export async function generateSignedReportDownload(job: Pick<ReportJob, 'id' | 'assessmentId' | 'r2Key'>): Promise<{ url: string; expiresAt: string }> {
  const e = env();
  if (!job.r2Key) throw new Error('report_not_ready');
  const object = await e.REPORTS_BUCKET.get(job.r2Key);
  if (!object) throw new Error('report_not_found');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const token = await signDownloadToken(job.assessmentId, job.id, job.r2Key, e.SESSION_SECRET, Math.floor(expiresAt.getTime() / 1000));
  const url = `${e.BASE_URL || ''}/v1/assessments/${job.assessmentId}/report?token=${encodeURIComponent(token)}`;
  return { url, expiresAt: expiresAt.toISOString() };
}

export async function signDownloadToken(assessmentId: string, jobId: string, r2Key: string, secret: string, expiresAtOverride?: number): Promise<string> {
  const expiresAt = expiresAtOverride ?? Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const payload = `${assessmentId}:${jobId}:${r2Key}:${expiresAt}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${payload}:${hex}`;
}

export async function verifyDownloadToken(token: string, secret: string): Promise<{ assessmentId: string; jobId: string; r2Key: string } | null> {
  const [assessmentId, jobId, r2Key, expiresAtStr, hex] = token.split(':');
  if (!assessmentId || !jobId || !r2Key || !expiresAtStr || !hex) return null;
  if (Number(expiresAtStr) < Math.floor(Date.now() / 1000)) return null;
  const payload = `${assessmentId}:${jobId}:${r2Key}:${expiresAtStr}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (!constantTimeEqual(hex, expectedHex)) return null;
  return { assessmentId, jobId, r2Key };
}

export function createReportDownloadResponse(
  object: { body: BodyInit; httpMetadata?: { contentType?: string } },
  filename: string,
): Response {
  const safeFilename = filename.replace(/["\r\n]/g, '_');
  return new Response(object.body, {
    status: 200,
    headers: {
      'Content-Type': object.httpMetadata?.contentType || 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function mapReportJob(row: unknown): ReportJob {
  const r = row as Record<string, unknown>;
  return {
    id: r.id as string,
    assessmentId: r.assessment_id as string,
    orderId: (r.order_id as string | null) ?? null,
    plan: (r.plan as Plan | null) ?? null,
    reportVersion: (r.report_version as string) || 'legacy-v0',
    status: r.status as ReportJobStatus,
    message: (r.message as string | null) ?? null,
    r2Key: (r.r2_key as string | null) ?? null,
    deliveryStatus: (r.delivery_status as ReportJob['deliveryStatus']) || 'pending',
    deliveryError: (r.delivery_error as string | null) ?? null,
    deliveredAt: (r.delivered_at as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export async function resendReportLink(job: ReportJob, toEmail: string): Promise<void> {
  const e = env();
  if (!e.RESEND_API_KEY) throw new Error('resend_not_configured');
  if (!e.RESEND_FROM) throw new Error('resend_from_not_configured');
  const { url, expiresAt } = await generateSignedReportDownload(job);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: e.RESEND_FROM,
      to: toEmail,
      subject: `Your AI Career Test ${job.plan === 'resume' ? 'Resume Direction Pack' : 'Full Career Report'}`,
      text: `Here is your secure report link. It expires at ${expiresAt}.\n\n${url}\n\nIf you did not request this report, you can safely ignore this email.`,
    }),
  });
  if (!response.ok) throw new Error(`resend_failed_${response.status}`);
}

export { generateToken } from './crypto';
