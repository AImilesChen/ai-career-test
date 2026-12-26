import { env } from './env';
import { constantTimeEqual, generateId } from './crypto';
import { buildDeepSeekChatRequest, resolveReportProviderConfig } from './report-provider';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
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

export async function createReportJob(assessmentId: string, orderId?: string): Promise<ReportJob> {
  const id = generateId('job');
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
    const { r2Key } = await generateReportContent(job.assessmentId, anonymousAssessmentData(assessmentRow));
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
  if (!['failed', 'retry_wait'].includes(job.status) || job.attemptCount >= 3) return job;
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
  const worksheetPages = [
    ['Career reflection worksheet', ['Which parts of the report feel most accurate?', 'Which recommendation needs real-world validation?', 'What evidence would change your current direction?']],
    ['Role comparison worksheet', ['Compare your top two paths by daily work, entry requirements, and learning curve.', 'Record one assumption to verify for each path.', 'Choose one low-risk experiment for the next seven days.']],
    ['Skill-gap sprint', ['Select one role-relevant skill gap.', 'Define a small proof-of-work artifact.', 'Set a completion date and a reviewer.']],
    ['30-day action tracker', ['Week 1: validate target roles with real job descriptions.', 'Week 2: begin one proof-of-work project.', 'Week 3: collect feedback and revise.', 'Week 4: review evidence and choose the next step.']],
    ['60-day progress review', ['List completed evidence, conversations, and applications.', 'Identify the strongest signal of fit.', 'Remove or redesign one action that produced no useful evidence.']],
    ['90-day decision review', ['Summarize what you learned about role fit.', 'Decide whether to continue, adjust, or test an adjacent role.', 'Define the next measurable 30-day outcome.']],
    ['Resume evidence planner', ['For each target skill, write one truthful example.', 'Add the action you took and the measurable result.', 'Remove claims you cannot support in an interview.']],
    ['Interview story planner', ['Situation: provide only necessary context.', 'Action: explain your own decisions and contribution.', 'Result: state the outcome accurately.', 'Reflection: explain what you learned.']],
    ['Weekly career review', ['What did I complete this week?', 'What evidence did I gain?', 'What is blocked?', 'What is the smallest useful next action?']],
  ] as const;
  while (document.getPageCount() < 10) {
    const index = Math.min(document.getPageCount() - 1, worksheetPages.length - 1);
    const [title, prompts] = worksheetPages[index];
    const worksheet = document.addPage(pageSize);
    worksheet.drawText(title, { x: margin, y: pageSize[1] - margin, size: 16, font: bold, color: rgb(0.08, 0.1, 0.15) });
    let worksheetY = pageSize[1] - margin - 36;
    worksheet.drawText('Use this page to turn the report into evidence-based next steps.', { x: margin, y: worksheetY, size: 10.5, font, color: rgb(0.2, 0.23, 0.3) });
    worksheetY -= 34;
    for (const prompt of prompts) {
      worksheet.drawText(`- ${prompt}`, { x: margin, y: worksheetY, size: 10.5, font, color: rgb(0.08, 0.1, 0.15) });
      worksheetY -= 24;
      for (let lineIndex = 0; lineIndex < 5; lineIndex += 1) {
        worksheet.drawLine({ start: { x: margin, y: worksheetY }, end: { x: pageSize[0] - margin, y: worksheetY }, thickness: 0.5, color: rgb(0.75, 0.78, 0.82) });
        worksheetY -= 22;
      }
      worksheetY -= 12;
    }
  }
  document.setTitle('AI Career Test Report');
  document.setProducer('AI Career Test');
  return document.save();
}

export async function generateReportContent(assessmentId: string, assessmentData: unknown): Promise<{ r2Key: string; content: string }> {
  const e = env();
  const { apiKey, apiBase, model } = resolveReportProviderConfig(e);
  const prompt = buildReportPrompt(assessmentData);
  const response = await fetch(`${apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildDeepSeekChatRequest(model, prompt)),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`report_provider_failed_${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('report_provider_empty_content');
  const r2Key = `reports/${assessmentId}_${Date.now()}.pdf`;
  const credit = (assessmentData as { algorithmVersion?: string } | null)?.algorithmVersion === 'career-fit-v2.0.0'
    ? '\n\nAdapted from O*NET 31.1, USDOL/ETA (CC BY 4.0). Changes and attribution: aicareertest.work/methodology#data-sources'
    : '';
  const pdf = await createReportPdf(content + credit);
  await env().REPORTS_BUCKET.put(r2Key, pdf, {
    httpMetadata: { contentType: 'application/pdf' },
    customMetadata: { assessmentId },
  });
  return { r2Key, content };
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
    return typeof score === 'number' && Number.isFinite(score) ? [[key, score]] : [];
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

export function buildReportPrompt(assessmentData: unknown): string {
  return `Create a compact career report from only the aggregate assessment data below. Output exactly these Markdown headings, in order, and no introduction:
## 1. Executive summary and limits
## 2. Interests
## 3. Personality and work style
## 4. Work values
## 5. Skills and AI readiness
## 6. Top 5 career matches
## 7. Skill gaps and development
## 8. AI risk and leverage
## 9. 30/60/90-day roadmap
## 10. Resume and interview themes
Sections 1-5 and 7-10: exactly 2 concise sentences each. Section 6: exactly 5 one-sentence bullets, each naming the role, fit evidence, one trade-off, and one validation experiment. Be supportive and non-deterministic. Never claim this is professional career advice or promise an employment outcome. Do not invent personal facts that are absent from the aggregate data. Complete all headings.
For career-fit-v2, rank only by interests (65%), work style (20%) and self-rated skills (15%). Values and AI readiness guide follow-up questions only. Treat occupation IDs as labels without their trailing codes. If responseQuality is limited, present the five occupations as unranked exploration examples without fit scores or a preferred career.
Assessment data: ${JSON.stringify(assessmentData)}`;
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
