import { env } from './env';
import { constantTimeEqual, generateId } from './crypto';
import { buildCareerReportRequest, resolveReportProviderConfig } from './report-provider';
import { buildReportPrompt, parseReport, reportContext } from './career-report';
import { createReportPdf } from './career-report-pdf';
import { recordTerminalReportFailure } from './commerce-remediation';
import { canonicalCareerId } from './provider-safety';
import { sendResendEmail } from './resend-email';

export type ReportJobStatus = 'queued' | 'generating' | 'retry_wait' | 'ready' | 'failed' | 'failed_final';

export interface ReportJob {
  id: string;
  assessmentId: string;
  status: ReportJobStatus;
  message: string | null;
  r2Key: string | null;
  deliveryStatus: 'pending' | 'sent' | 'failed';
  deliveryError: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  orderId: string | null;
  attemptCount: number;
}

export async function createReportJob(assessmentId: string, orderId?: string, fromCheckout = false): Promise<ReportJob> {
  const id = generateId(fromCheckout ? 'job_r5' : 'job');
  const now = new Date().toISOString();
  await env().DB.prepare(
    "INSERT INTO report_jobs (id, assessment_id, order_id, status, message, r2_key, created_at, updated_at) VALUES (?, ?, ?, 'queued', ?, ?, ?, ?)",
  )
    .bind(id, assessmentId, orderId ?? null, null, null, now, now)
    .run();
  return {
    id,
    assessmentId,
    status: 'queued',
    message: null,
    r2Key: null,
    deliveryStatus: 'pending',
    deliveryError: null,
    deliveredAt: null,
    createdAt: now,
    updatedAt: now,
    orderId: orderId ?? null,
    attemptCount: 0,
  };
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
  const row = await env().DB.prepare('SELECT * FROM report_jobs WHERE order_id = ? ORDER BY updated_at DESC,id DESC LIMIT 1').bind(orderId).first();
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
  const claimedAt = new Date().toISOString();
  const claim = await env().DB.prepare(
    `UPDATE report_jobs SET status = 'generating', message = ?, updated_at = ?
     WHERE id = ? AND assessment_id = ? AND status IN ('queued', 'failed') AND r2_key IS NULL
       AND COALESCE(message,'') NOT IN ('Access revoked','report_retention_expired')
       AND EXISTS (
         SELECT 1 FROM orders o WHERE o.id = report_jobs.order_id AND o.assessment_id = report_jobs.assessment_id
           AND o.plan IN ('report','resume') AND o.status IN ('paid','fulfilled') AND o.entitlement = 'active')`,
  ).bind('Generating report', claimedAt, job.id, job.assessmentId).run();
  if (Number(claim.meta?.changes || 0) === 0) {
    return (await getReportJob(job.id)) || job;
  }
  try {
    const assessmentRow = await env().DB.prepare(
      'SELECT totals, strongest, matches, result_json, algorithm_version, data_version FROM assessments WHERE id = ?',
    ).bind(job.assessmentId).first();
    if (!assessmentRow) throw new Error('assessment_not_found');
    const { r2Key } = await generateReportContent(job.assessmentId, anonymousAssessmentData(assessmentRow));
    // The order may have been refunded or the report retired while the model was running.
    const saved = await env().DB.prepare(
      `UPDATE report_jobs SET status = 'ready', message = 'Report ready', r2_key = ?, updated_at = ?
       WHERE id = ? AND assessment_id = ? AND status = 'generating' AND updated_at = ?
       AND EXISTS (
         SELECT 1 FROM orders o WHERE o.id = report_jobs.order_id AND o.assessment_id = report_jobs.assessment_id
           AND o.plan IN ('report','resume') AND o.status IN ('paid','fulfilled') AND o.entitlement = 'active')`,
    ).bind(r2Key, new Date().toISOString(), job.id, job.assessmentId, claimedAt).run();
    if (!Number(saved.meta?.changes)) {
      await env().REPORTS_BUCKET.delete(r2Key);
      return (await getReportJob(job.id)) || job;
    }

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
          await resendReportLink(job.assessmentId, r2Key, email);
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
    if (job.orderId) await recordTerminalReportFailure(job.orderId, job.id, message);
    else await updateReportJobStatus(job.id, 'failed', message);
    throw error;
  }
}


export async function retryReportJob(id: string): Promise<ReportJob | null> {
  const job = await getReportJob(id);
  if (!job) return null;
  if (!job.orderId || !['failed', 'retry_wait'].includes(job.status) || job.attemptCount >= 3) return job;
  await env().DB.prepare(
    `UPDATE report_jobs SET status='queued', message='Retrying generation', updated_at=?
     WHERE id=? AND status IN ('failed','retry_wait') AND attempt_count < 3 AND r2_key IS NULL
       AND COALESCE(message,'') NOT IN ('Access revoked','report_retention_expired')
       AND EXISTS (SELECT 1 FROM orders o WHERE o.id=report_jobs.order_id AND o.assessment_id=report_jobs.assessment_id
         AND o.plan IN ('report','resume') AND o.status IN ('paid','fulfilled') AND o.entitlement='active')`,
  ).bind(new Date().toISOString(),id).run();
  return getReportJob(id);
}

export async function generateReportContent(assessmentId: string, assessmentData: ReturnType<typeof anonymousAssessmentData>): Promise<{ r2Key: string }> {
  const e = env();
  const { apiKey, apiBase, model } = resolveReportProviderConfig(e);
  const context = reportContext(assessmentData);
  const prompt = buildReportPrompt(context);
  const response = await fetch(`${apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildCareerReportRequest(model, prompt)),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`report_provider_failed_${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }> };
  if (data.choices?.[0]?.finish_reason !== 'stop') throw new Error('report_provider_incomplete');
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('report_provider_empty_content');
  const r2Key = `reports/${assessmentId}_${Date.now()}.pdf`;
  const analysis = parseReport(content, context);
  const pdf = await createReportPdf(context, analysis, e.ASSETS);
  await e.REPORTS_BUCKET.put(r2Key, pdf, {
    httpMetadata: { contentType: 'application/pdf' },
    customMetadata: { assessmentId },
  });
  return { r2Key };
}

const REPORT_SCORE_KEYS = {
  riasec: ['realistic', 'investigative', 'artistic', 'social', 'enterprising', 'conventional'],
  bigFive: ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionalStability'],
  workValues: ['stability', 'autonomy', 'impact', 'compensation', 'growth', 'creativity'],
  skills: ['communication', 'analysis', 'digitalFluency', 'planning', 'adaptability'],
  aiReadiness: ['learning', 'taskIdentification', 'outputJudgment', 'privacy', 'execution', 'experimentation', 'overall'],
  totals: ['interests', 'personality', 'values', 'skills'],
} as const;
const REPORT_MATCH_SCORE_KEYS = ['matchScore', 'interestFit', 'personalityFit', 'valuesFit', 'skillsFit', 'aiLeverageScore'] as const;
const REPORT_DIMENSIONS = new Set(REPORT_SCORE_KEYS.totals);

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

function allowlistedScores(value: unknown, keys: readonly string[]): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  return Object.fromEntries(keys.flatMap((key) => {
    const score = source[key];
    return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100 ? [[key, score]] : [];
  }));
}

function safeVersion(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : null;
}

export function anonymousAssessmentData(row: Record<string, unknown>) {
  const rawScoring = parseJsonValue(row.result_json);
  const scoringSource = rawScoring && typeof rawScoring === 'object' && !Array.isArray(rawScoring)
    ? rawScoring as Record<string, unknown>
    : {};
  const strongest = typeof scoringSource.strongest === 'string' && REPORT_DIMENSIONS.has(scoringSource.strongest as typeof REPORT_SCORE_KEYS.totals[number])
    ? scoringSource.strongest
    : null;
  const careerMatches = Array.isArray(scoringSource.careerMatches)
    ? scoringSource.careerMatches.slice(0, 5).flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
      const match = candidate as Record<string, unknown>;
      const id = canonicalCareerId(match.title);
      if (!id) return [];
      return [{ careerId: id, ...allowlistedScores(match, REPORT_MATCH_SCORE_KEYS) }];
    })
    : [];
  const scoring = {
    ...(scoringSource.responseQuality === 'limited' ? { responseQuality: 'limited' } : {}),
    riasec: allowlistedScores(scoringSource.riasec, REPORT_SCORE_KEYS.riasec),
    bigFive: allowlistedScores(scoringSource.bigFive, REPORT_SCORE_KEYS.bigFive),
    workValues: allowlistedScores(scoringSource.workValues, REPORT_SCORE_KEYS.workValues),
    skills: allowlistedScores(scoringSource.skills, REPORT_SCORE_KEYS.skills),
    aiReadiness: allowlistedScores(scoringSource.aiReadiness, REPORT_SCORE_KEYS.aiReadiness),
    totals: allowlistedScores(scoringSource.totals, REPORT_SCORE_KEYS.totals),
    ...(strongest ? { strongest } : {}),
    careerMatches,
  };

  const legacyMatches = parseJsonValue(row.matches);
  const legacyStrongest = typeof row.strongest === 'string' && REPORT_DIMENSIONS.has(row.strongest as typeof REPORT_SCORE_KEYS.totals[number])
    ? row.strongest
    : null;
  return {
    scoring,
    algorithmVersion: safeVersion(row.algorithm_version),
    dataVersion: safeVersion(row.data_version),
    legacySummary: {
      totals: allowlistedScores(parseJsonValue(row.totals), REPORT_SCORE_KEYS.totals),
      strongest: legacyStrongest,
      careerIds: Array.isArray(legacyMatches) ? legacyMatches.slice(0, 5).map(canonicalCareerId).filter((id): id is string => Boolean(id)) : [],
    },
  };
}

export async function generateSignedReportDownload(
  assessmentId: string,
  r2Key: string,
  ttlSeconds = 7 * 24 * 60 * 60,
  purpose: 'download' | 'viewer' = 'download',
): Promise<{ url: string; expiresAt: string }> {
  const e = env();
  const object = await e.REPORTS_BUCKET.get(r2Key);
  if (!object) throw new Error('report_not_found');
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  const token = await signDownloadToken(assessmentId, r2Key, e.SESSION_SECRET, Math.floor(expiresAt.getTime() / 1000), purpose);
  const url = `${e.BASE_URL || ''}/v1/assessments/${assessmentId}/report?token=${encodeURIComponent(token)}`;
  return { url, expiresAt: expiresAt.toISOString() };
}

export async function signDownloadToken(assessmentId: string, r2Key: string, secret: string, expiresAtOverride?: number, purpose: 'download' | 'viewer' = 'download'): Promise<string> {
  const expiresAt = expiresAtOverride ?? Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const payload = `${assessmentId}:${r2Key}:${expiresAt}:${purpose}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${payload}:${hex}`;
}

export async function verifyDownloadToken(token: string, secret: string): Promise<{ assessmentId: string; r2Key: string; purpose: 'download' | 'viewer' } | null> {
  const parts = token.split(':');
  const legacy = parts.length === 4;
  const [assessmentId, r2Key, expiresAtStr] = parts;
  const purpose = legacy ? 'download' : parts[3];
  const hex = legacy ? parts[3] : parts[4];
  if (!assessmentId || !r2Key || !expiresAtStr || !hex) return null;
  if (purpose !== 'download' && purpose !== 'viewer') return null;
  if (Number(expiresAtStr) < Math.floor(Date.now() / 1000)) return null;
  const payload = legacy ? `${assessmentId}:${r2Key}:${expiresAtStr}` : `${assessmentId}:${r2Key}:${expiresAtStr}:${purpose}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (!constantTimeEqual(hex, expectedHex)) return null;
  return { assessmentId, r2Key, purpose };
}

export function createReportDownloadResponse(
  object: { body: BodyInit; httpMetadata?: { contentType?: string } },
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): Response {
  const safeFilename = filename.replace(/["\r\n]/g, '_');
  return new Response(object.body, {
    status: 200,
    headers: {
      'Content-Type': disposition === 'inline' ? 'application/pdf' : object.httpMetadata?.contentType || 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      ...(disposition === 'inline' ? {
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
        'X-Frame-Options': 'SAMEORIGIN',
      } : {}),
    },
  });
}

function mapReportJob(row: unknown): ReportJob {
  const r = row as Record<string, unknown>;
  return {
    id: r.id as string,
    assessmentId: r.assessment_id as string,
    status: r.status as ReportJobStatus,
    message: (r.message as string | null) ?? null,
    r2Key: (r.r2_key as string | null) ?? null,
    deliveryStatus: (r.delivery_status as ReportJob['deliveryStatus']) || 'pending',
    deliveryError: (r.delivery_error as string | null) ?? null,
    deliveredAt: (r.delivered_at as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    orderId: (r.order_id as string | null) ?? null,
    attemptCount: Number(r.attempt_count || 0),
  };
}

export async function resendReportLink(assessmentId: string, r2Key: string, toEmail: string): Promise<void> {
  const e = env();
  if (!e.RESEND_API_KEY) throw new Error('resend_not_configured');
  if (!e.RESEND_FROM) throw new Error('resend_from_not_configured');
  const { url, expiresAt } = await generateSignedReportDownload(assessmentId, r2Key);
  await sendResendEmail({
    apiKey: e.RESEND_API_KEY,
    from: e.RESEND_FROM,
    to: toEmail,
    subject: 'Your AI Career Test report link',
    text: `Here is your secure report link. It expires at ${expiresAt}.\n\n${url}\n\nIf you did not request this report, you can safely ignore this email.`,
  });
}

export { generateToken } from './crypto';
