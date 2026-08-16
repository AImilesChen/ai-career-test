import { generateId, sha256 } from './crypto';
import { env } from './env';
import { getSession, type Session } from './session';
import { generateResumeHealthFindings, type ResumeHealthFindingDraft } from './resume-health-provider';

type Row = Record<string, unknown>;
type Statement = { first<T = Row>(): Promise<T | null>; run(): Promise<{ meta?: { changes?: number } }>; all<T = Row>(): Promise<{ results: T[] }> };
type Db = { prepare(sql: string): { bind(...values: unknown[]): Statement }; batch(statements: unknown[]): Promise<Array<{ meta?: { changes?: number } }>> };

const RULES_VERSION = 'resume-health-v2.1';
const nowIso = () => new Date().toISOString();
const futureIso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const safeError = (message: string, status: number, code: string) => Object.assign(new Error(message), { status, code });
const db = () => env().DB as Db;

function ownerClause(session: Session): [string, string] {
  return session.userId ? ['a.owner_user_id = ?', session.userId] : ['a.owner_session_id = ? AND a.owner_user_id IS NULL', session.id];
}

function assertMutableRequest(request: Request): void {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  let originValue = '';
  try { originValue = origin ? new URL(origin).origin : ''; } catch { /* rejected below */ }
  const configured = [env().BASE_URL, ...(env().FRONTEND_ORIGIN || '').split(',')]
    .filter(Boolean)
    .map((value) => new URL(String(value)).origin);
  if (!originValue || (fetchSite && !['same-origin', 'same-site'].includes(fetchSite))
    || ![new URL(request.url).origin, ...configured].includes(originValue)) {
    throw safeError('Cross-site mutable resume requests are forbidden.', 403, 'csrf_rejected');
  }
}

async function sessionFor(request: Request): Promise<Session> {
  const session = await getSession(request);
  if (!session) throw safeError('Session expired.', 401, 'session_expired');
  return session;
}

async function checkAiRateLimit(session: Session, scanId: string): Promise<void> {
  const windowStart = Math.floor(Date.now() / 600_000) * 600_000;
  const key = `resume_health_ai:${session.userId ? `user:${session.userId}` : `session:${session.id}`}:${scanId}`;
  const allowed = await db().prepare(`INSERT INTO rate_limits (key, window_start, count, updated_at)
    VALUES (?, ?, 1, ?) ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
    WHERE count < 2 RETURNING count`).bind(key, windowStart, Date.now()).first<Row>();
  if (!allowed) throw safeError('Optional AI review retry limit reached. Try again later.', 429, 'resume_health_ai_rate_limited');
}

async function sourceRow(scanId: string, session: Session): Promise<Row> {
  const [owner, bind] = ownerClause(session);
  const row = await db().prepare(`SELECT a.id, a.document_id, a.owner_session_id, a.owner_user_id, a.status,
      a.requires_pack, a.source_checksum, d.parsed_text, d.delete_at,
      j.encrypted_text AS job_description
    FROM analyses a
    JOIN resume_documents d ON d.id = a.document_id
    LEFT JOIN job_descriptions j ON j.scan_id = a.id
    WHERE a.id = ? AND ${owner}`).bind(scanId, bind).first<Row>();
  if (!row) {
    const exists = await db().prepare('SELECT id FROM analyses WHERE id = ?').bind(scanId).first<Row>();
    throw safeError(exists ? 'This resource belongs to another account.' : 'Resource not found.', exists ? 403 : 404, exists ? 'forbidden' : 'not_found');
  }
  if (row.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  if (!['no_jd_result', 'jd_mapped_result', 'scan_ready'].includes(String(row.status))) throw safeError('The canonical scan is not ready.', 409, 'scan_not_ready');
  if (Number(row.requires_pack) === 1) {
    const key = session.userId ? `user:${session.userId}` : `session:${session.id}`;
    const access = await db().prepare('SELECT entitlement_status FROM resume_usage_ledger WHERE subject_key = ?').bind(key).first<Row>();
    if (access?.entitlement_status !== 'active') throw safeError('Your Resume Pack is not active.', 403, 'entitlement_revoked');
  }
  if (typeof row.parsed_text !== 'string' || !row.parsed_text.trim()) throw safeError('The private resume source is unavailable.', 409, 'resume_source_missing');
  return row;
}

function normalizeLine(line: string): string {
  return line.toLowerCase().replace(/^[\s•●▪◦*-]+/, '').replace(/[^\p{L}\p{N}%+#]+/gu, ' ').trim();
}

export type ResumeHealthStrength = {
  code: string;
  title: string;
  detail: string;
  evidence: string[];
};

export type ResumeHealthSnapshot = {
  sections: string[];
  metrics: { wordCount: number; bulletCount: number; quantifiedStatementCount: number; datedEntryCount: number };
  highlights: string[];
  strengths: ResumeHealthStrength[];
};

const bulletPattern = /^[\s]*[•●▪◦*-]\s+/;
const actionOpeningPattern = /^(?:[•●▪◦*-]\s*)?(?:achieved|accelerated|automated|built|created|cut|delivered|designed|developed|drove|established|expanded|generated|grew|improved|increased|launched|led|managed|optimized|reduced|shipped|streamlined)\b/i;
const passiveOpeningPattern = /^(?:[•●▪◦*-]\s*)?(?:responsible for|worked on|helped with|assisted with|participated in)\b/i;
const quantifiedPattern = /(?:\b\d+(?:[.,]\d+)?\b|[$£€¥]\s*\d+)/i;
const dateRangePattern = /\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:(?:19|20)\d{2}|present|current|now)\b/i;

const sectionMatchers: Array<[string, RegExp]> = [
  ['Summary', /^(?:professional\s+)?(?:summary|profile|objective|about)$/i],
  ['Experience', /^(?:professional\s+|work\s+)?(?:experience|employment|work history|career history)$/i],
  ['Education', /^(?:education|academic background|qualifications)$/i],
  ['Skills', /^(?:technical\s+|core\s+)?(?:skills|competencies|expertise|technologies)$/i],
  ['Projects', /^(?:selected\s+|key\s+)?projects$/i],
  ['Certifications', /^(?:certifications|certificates|licenses)$/i],
  ['Languages', /^languages$/i],
  ['Awards', /^(?:awards|honors|achievements)$/i],
];

export function buildResumeHealthSnapshot(resumeText: string): ResumeHealthSnapshot {
  const lines = resumeText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const recognized = lines.flatMap((line, index) => {
    const match = sectionMatchers.find(([, matcher]) => matcher.test(line.replace(/[:：]\s*$/, '')));
    return match ? [{ label: match[0], line, index }] : [];
  }).filter((section, index, all) => all.findIndex((candidate) => candidate.label === section.label) === index);
  const bulletEntries = lines.flatMap((line, index) => bulletPattern.test(line) ? [{ line, index }] : []);
  const experienceStart = recognized.find((section) => section.label === 'Experience')?.index;
  const experienceEnd = experienceStart === undefined ? undefined : recognized.find((section) => section.index > experienceStart)?.index ?? lines.length;
  const experienceLines = bulletEntries
    .filter((entry) => experienceStart === undefined
      ? actionOpeningPattern.test(entry.line) || passiveOpeningPattern.test(entry.line)
      : entry.index > experienceStart && entry.index < Number(experienceEnd))
    .map((entry) => entry.line);
  const bulletLines = bulletEntries.map((entry) => entry.line);
  const quantifiedLines = experienceLines.filter((line) => quantifiedPattern.test(line));
  const actionLines = experienceLines.filter((line) => actionOpeningPattern.test(line));
  const sections = recognized.map((section) => section.label);
  const highlights = [...quantifiedLines, ...actionLines, ...bulletLines]
    .filter((line, index, all) => all.indexOf(line) === index)
    .slice(0, 3);
  const strengths: ResumeHealthStrength[] = [];
  if (quantifiedLines.length) strengths.push({
    code: 'quantified_impact',
    title: 'Quantified impact is visible',
    detail: 'Specific results make the contribution easier to understand.',
    evidence: quantifiedLines.slice(0, 2),
  });
  if (actionLines.length) strengths.push({
    code: 'action_led_experience',
    title: 'Action-led experience statements',
    detail: 'These statements begin with clear ownership or delivery actions.',
    evidence: actionLines.slice(0, 2),
  });
  if (sections.length >= 2) strengths.push({
    code: 'recognizable_structure',
    title: 'Recognizable resume structure',
    detail: `The parser recognized ${sections.length} core sections.`,
    evidence: recognized.slice(0, 4).map((section) => section.line),
  });
  return {
    sections,
    metrics: {
      wordCount: resumeText.match(/[\p{L}\p{N}+#%]+/gu)?.length || 0,
      bulletCount: bulletLines.length,
      quantifiedStatementCount: bulletLines.filter((line) => quantifiedPattern.test(line)).length,
      datedEntryCount: lines.filter((line) => dateRangePattern.test(line)).length,
    },
    highlights,
    strengths,
  };
}

export function buildDeterministicResumeHealthFindings(resumeText: string): ResumeHealthFindingDraft[] {
  const lines = resumeText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const findings: ResumeHealthFindingDraft[] = [];
  const seen = new Map<string, string>();
  for (const line of lines) {
    const normalized = normalizeLine(line);
    if (normalized.length < 18) continue;
    const first = seen.get(normalized);
    if (first) {
      findings.push({ category: 'duplication', severity: 'medium', code: 'exact_duplicate_statement', title: 'Repeated statement', detail: 'The same substantive statement appears more than once. Confirm whether both occurrences are intentional.', evidence: [first, line], source: 'deterministic' });
      break;
    }
    seen.set(normalized, line);
  }

  const reversedRange = /\b((?:19|20)\d{2})\s*(?:[-–—]|to)\s*((?:19|20)\d{2})\b/gi;
  for (const line of lines) {
    for (const match of line.matchAll(reversedRange)) {
      if (Number(match[1]) > Number(match[2])) {
        findings.push({ category: 'chronology', severity: 'high', code: 'reversed_date_range', title: 'Date range runs backward', detail: 'The start year is later than the end year. Check the chronology before using this version.', evidence: [match[0]], source: 'deterministic' });
        break;
      }
    }
    if (findings.some((finding) => finding.code === 'reversed_date_range')) break;
  }

  const placeholder = lines.find((line) => /\b(?:lorem ipsum|tbd|todo|insert (?:metric|detail|text) here)\b|\[(?:insert|add) [^\]]+\]/i.test(line));
  if (placeholder) findings.push({ category: 'clarity', severity: 'high', code: 'unfinished_placeholder', title: 'Unfinished placeholder', detail: 'This line contains placeholder language and may expose an unfinished draft.', evidence: [placeholder], source: 'deterministic' });

  const vague = lines.find((line) => /^(?:[-•*]\s*)?(?:responsible for|worked on|helped with)\s+(?:various|multiple|many|different)?\s*(?:tasks|things|projects|activities)\.?$/i.test(line));
  if (vague) findings.push({ category: 'clarity', severity: 'low', code: 'vague_responsibility_statement', title: 'Vague responsibility statement', detail: 'This statement does not identify the work or outcome. Clarify it only with facts you can support.', evidence: [vague], source: 'deterministic' });

  const headingIndexes = lines.flatMap((line, index) => sectionMatchers.some(([, matcher]) => matcher.test(line.replace(/[:：]\s*$/, ''))) ? [index] : []);
  const experienceMatcher = sectionMatchers.find(([label]) => label === 'Experience')?.[1];
  const experienceHeading = experienceMatcher ? lines.findIndex((line) => experienceMatcher.test(line.replace(/[:：]\s*$/, ''))) : -1;
  const nextHeading = experienceHeading < 0 ? -1 : headingIndexes.find((index) => index > experienceHeading) ?? lines.length;
  const bulletLines = lines.filter((line, index) => bulletPattern.test(line) && (experienceHeading < 0
    ? actionOpeningPattern.test(line) || passiveOpeningPattern.test(line)
    : index > experienceHeading && index < nextHeading));
  const nonQuantifiedBullets = bulletLines.filter((line) => !quantifiedPattern.test(line));
  if (bulletLines.length >= 2 && nonQuantifiedBullets.length === bulletLines.length
    && !findings.some((finding) => finding.code === 'exact_duplicate_statement')) {
    findings.push({
      category: 'clarity', severity: 'low', code: 'outcomes_not_quantified', title: 'Results are not yet quantified',
      detail: 'These experience statements describe work but do not show scale or outcome. Add a number or measurable result only when the fact is true and supportable.',
      evidence: nonQuantifiedBullets.slice(0, 2), source: 'deterministic',
    });
  }
  const passiveBullets = bulletLines.filter((line) => passiveOpeningPattern.test(line));
  if (passiveBullets.length) findings.push({
    category: 'clarity', severity: 'low', code: 'passive_bullet_opening', title: 'Ownership could be clearer',
    detail: 'These statements open with passive responsibility language. Name the action, scope, or result only when the fact is true and supportable.',
    evidence: passiveBullets.slice(0, 2), source: 'deterministic',
  });

  return findings;
}

function findingKey(finding: ResumeHealthFindingDraft): string {
  return `${finding.code}:${finding.evidence.join('|').toLowerCase()}`;
}

function summaryFor(findings: ResumeHealthFindingDraft[]) {
  return {
    total: findings.length,
    high: findings.filter((finding) => finding.severity === 'high').length,
    medium: findings.filter((finding) => finding.severity === 'medium').length,
    low: findings.filter((finding) => finding.severity === 'low').length,
  };
}

async function dto(scanId: string, session: Session): Promise<Row> {
  const [owner, bind] = ownerClause(session);
  const run = await db().prepare(`SELECT h.* FROM resume_health_runs h JOIN analyses a ON a.id = h.analysis_id WHERE h.analysis_id = ? AND ${owner}`)
    .bind(scanId, bind).first<Row>();
  if (!run) throw safeError('Resume Health V2 has not been generated for this scan.', 404, 'resume_health_not_ready');
  const rows = await db().prepare(`SELECT id, category, severity, code, title, detail, evidence_json, source
    FROM resume_health_findings
    WHERE run_id = ? AND lease_token = (SELECT lease_token FROM resume_health_runs WHERE id = ?)
    ORDER BY CASE severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, created_at, id`)
    .bind(run.id, run.id).all<Row>();
  const summary = JSON.parse(String(run.summary_json || '{}')) as Record<string, unknown>;
  const snapshot = summary.snapshot && typeof summary.snapshot === 'object' ? summary.snapshot as ResumeHealthSnapshot : undefined;
  return {
    id: run.id,
    scanId,
    status: run.status,
    aiStatus: run.ai_status,
    rulesVersion: run.rules_version,
    hasJobDescription: Number(run.has_job_description) === 1,
    targetContext: Number(run.has_job_description) === 1
      ? { status: 'AVAILABLE', message: 'Role-specific context was available to the sidecar diagnostic.' }
      : { status: 'NOT_AVAILABLE_NO_JD', message: 'No job description was provided. Role-specific coverage is unavailable; no target-match claims were generated.' },
    summary: {
      total: Number(summary.total || 0), high: Number(summary.high || 0),
      medium: Number(summary.medium || 0), low: Number(summary.low || 0),
    },
    snapshot: snapshot || { sections: [], metrics: { wordCount: 0, bulletCount: 0, quantifiedStatementCount: 0, datedEntryCount: 0 }, highlights: [], strengths: [] },
    findings: rows.results.map((row) => ({
      id: row.id, category: row.category, severity: row.severity, code: row.code,
      title: row.title, detail: row.detail, evidence: JSON.parse(String(row.evidence_json || '[]')), source: row.source,
    })),
    updatedAt: run.updated_at,
  };
}

export async function getResumeHealth(request: Request, scanId: string): Promise<Row> {
  const session = await sessionFor(request);
  const source = await sourceRow(scanId, session);
  const stored = await db().prepare('SELECT status, rules_version, source_checksum, context_checksum, updated_at FROM resume_health_runs WHERE analysis_id = ?').bind(scanId).first<Row>();
  if (stored) {
    const hasJobDescription = typeof source.job_description === 'string' && Boolean(source.job_description.trim());
    const contextChecksum = await sha256(hasJobDescription ? String(source.job_description) : 'NO_JOB_DESCRIPTION');
    const staleAnalyzing = stored.status === 'analyzing' && String(stored.updated_at) < new Date(Date.now() - 120_000).toISOString();
    if (stored.rules_version !== RULES_VERSION || stored.source_checksum !== source.source_checksum || stored.context_checksum !== contextChecksum || staleAnalyzing) {
      throw safeError('Resume Health V2 needs an isolated refresh.', 409, 'resume_health_stale');
    }
  }
  return dto(scanId, session);
}

export async function createResumeHealth(request: Request, scanId: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await sessionFor(request);
  const source = await sourceRow(scanId, session);
  let wantsAi = false;
  try {
    const body = await request.json() as { ai?: unknown };
    if (body.ai !== undefined && typeof body.ai !== 'boolean') throw safeError('Invalid Resume Health request.', 400, 'invalid_request');
    wantsAi = body.ai === true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) throw error;
  }

  const runId = `health_${scanId}`;
  const now = nowIso();
  const hasJobDescription = typeof source.job_description === 'string' && Boolean(source.job_description.trim());
  const contextChecksum = await sha256(hasJobDescription ? String(source.job_description) : 'NO_JOB_DESCRIPTION');
  const existing = await db().prepare('SELECT status, ai_status, rules_version, source_checksum, context_checksum, updated_at FROM resume_health_runs WHERE analysis_id = ?')
    .bind(scanId).first<Row>();
  const sourceChanged = Boolean(existing) && (existing?.rules_version !== RULES_VERSION || existing?.source_checksum !== source.source_checksum || existing?.context_checksum !== contextChecksum);
  if (existing && !sourceChanged && existing.status !== 'analyzing' && (!wantsAi || existing.ai_status === 'ready')) return dto(scanId, session);
  if (wantsAi) await checkAiRateLimit(session, scanId);
  const staleCutoff = new Date(Date.now() - 120_000).toISOString();
  const leaseToken = generateId('health_lease');

  if (sourceChanged) {
    await db().prepare(`UPDATE resume_health_runs SET status = 'analyzing', ai_status = ?, has_job_description = ?, rules_version = ?, source_checksum = ?, context_checksum = ?, lease_token = ?, summary_json = '{}', updated_at = ? WHERE analysis_id = ?`)
      .bind(wantsAi ? 'pending' : 'not_requested', hasJobDescription ? 1 : 0, RULES_VERSION, source.source_checksum, contextChecksum, leaseToken, now, scanId).run();
  } else if (existing) {
    if (existing.status === 'analyzing' && String(existing.updated_at) >= staleCutoff) return dto(scanId, session);
    const reclaimed = await db().prepare(`UPDATE resume_health_runs SET status = 'analyzing', ai_status = ?, lease_token = ?, updated_at = ?
      WHERE analysis_id = ? AND (status != 'analyzing' OR updated_at < ?)`)
      .bind(wantsAi ? 'pending' : 'not_requested', leaseToken, now, scanId, staleCutoff).run();
    if (!reclaimed.meta?.changes) return dto(scanId, session);
  } else {
    const claimed = await db().prepare(`INSERT INTO resume_health_runs
        (id, analysis_id, document_id, owner_session_id, owner_user_id, status, ai_status, has_job_description, rules_version, source_checksum, context_checksum, lease_token, summary_json, delete_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'analyzing', ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)
        ON CONFLICT(analysis_id) DO NOTHING`)
      .bind(runId, scanId, source.document_id, source.owner_session_id, source.owner_user_id, wantsAi ? 'pending' : 'not_requested', hasJobDescription ? 1 : 0, RULES_VERSION, source.source_checksum, contextChecksum, leaseToken, String(source.delete_at || futureIso(30)), now, now)
      .run();
    if (!claimed.meta?.changes) return dto(scanId, session);
  }

  const deterministic = buildDeterministicResumeHealthFindings(String(source.parsed_text));
  const snapshot = buildResumeHealthSnapshot(String(source.parsed_text));
  let ai: ResumeHealthFindingDraft[] = [];
  let aiStatus: 'not_requested' | 'ready' | 'unavailable' | 'invalid' = wantsAi ? 'ready' : 'not_requested';
  if (wantsAi) {
    try {
      ai = await generateResumeHealthFindings(String(source.parsed_text), hasJobDescription ? String(source.job_description) : '', env());
    } catch (error) {
      aiStatus = error instanceof Error && error.message === 'resume_health_ai_invalid_response' ? 'invalid' : 'unavailable';
    }
  }
  const unique = [...deterministic, ...ai].filter((finding, index, all) => all.findIndex((candidate) => findingKey(candidate) === findingKey(finding)) === index);
  const summary = { ...summaryFor(unique), snapshot };
  const finished = nowIso();
  const finalStatus = wantsAi && aiStatus !== 'ready' ? 'partial' : 'ready';
  const staged = unique.map((finding) => env().DB.prepare(`INSERT INTO resume_health_findings
      (id, run_id, analysis_id, category, severity, code, title, detail, evidence_json, source, lease_token, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(generateId('health_finding'), runId, scanId, finding.category, finding.severity, finding.code, finding.title, finding.detail, JSON.stringify(finding.evidence), finding.source, leaseToken, finished));
  const result = await db().batch([
    ...staged,
    env().DB.prepare(`UPDATE resume_health_runs SET status = ?, ai_status = ?, summary_json = ?, updated_at = ?
      WHERE id = ? AND status = 'analyzing' AND lease_token = ? AND source_checksum = ? AND context_checksum = ?`)
      .bind(finalStatus, aiStatus, JSON.stringify(summary), finished, runId, leaseToken, source.source_checksum, contextChecksum),
    env().DB.prepare(`DELETE FROM resume_health_findings WHERE run_id = ? AND lease_token != ?
      AND EXISTS (SELECT 1 FROM resume_health_runs WHERE id = ? AND lease_token = ? AND status IN ('ready','partial'))`)
      .bind(runId, leaseToken, runId, leaseToken),
  ]);
  const finalized = result[staged.length]?.meta?.changes;
  if (!finalized) {
    await db().prepare('DELETE FROM resume_health_findings WHERE run_id = ? AND lease_token = ?').bind(runId, leaseToken).run();
    throw safeError('Resume Health V2 could not finalize its isolated result.', 409, 'resume_health_finalization_conflict');
  }
  return dto(scanId, session);
}

