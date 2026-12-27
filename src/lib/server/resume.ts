import {buildReview} from './resume-feedback';
import {canonicalResume,revisionDelta,sameResume} from './resume-comparison';
import {ATS_RULES} from './resume-quality';
import { phaseThree, scanSession, recheckInfo, type ScanSession } from './career-access';
import { isResumeTemplate, type ResumeTemplate } from '@/lib/resume-templates';
import { generateId } from './crypto';
import { env } from './env';
import { getSession, type Session } from './session';
import { inspectResumeUpload, RESUME_MAX_BYTES } from './resume-contract';
import { buildActionableEvidenceGaps, buildDiagnostic, buildDocx, buildPdf, extractDocxText, extractPdfText, mapEvidence, renderAcceptedVersion, type PipelineSuggestion } from './resume-pipeline';
import { buildEvidenceMappedResumeTailoringInput, generateResumeTailoringResult, type ResumeTailoringGenerationDiagnostics } from './resume-tailoring-provider';
import { DELETE_STALE_TAILORING_GENERATION_REPLAY_SQL } from './resume-tailoring-replay';
import { TAILORING_POLICY_VERSION, tailoringOutcomeFor, tailoringStatusFor } from './resume-tailoring-outcome';

const RETENTION_DAYS = 30;
const EXPORT_TTL_MINUTES = 10;
type Row = Record<string, unknown>;
type Statement = { first<T = Row>(): Promise<T | null>; run(): Promise<{ meta?: { changes?: number } }>; all<T = Row>(): Promise<{ results: T[] }> };
type BatchResult = { meta?: { changes?: number } };
type Db = { prepare(sql: string): { bind(...values: unknown[]): Statement }; batch(statements: unknown[]): Promise<BatchResult[]> };

const nowIso = () => new Date().toISOString();
const futureIso = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
const subject = (session: Session) => session.userId ? `user:${session.userId}` : `session:${session.id}`;
const ownerWhere = (session: Session) => session.userId ? ['owner_user_id = ?', session.userId] : ['owner_session_id = ? AND owner_user_id IS NULL', session.id];
const safeError = (message: string, status: number, code: string) => Object.assign(new Error(message), { status, code });

async function sha256(value: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', value);
  return Array.from(new Uint8Array(digest)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
function db(): Db { return env().DB as Db; }
function bucket(): { put(key: string, value: ArrayBuffer | Uint8Array, options?: unknown): Promise<unknown>; get(key: string): Promise<{ body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer> } | null>; delete(key: string): Promise<void> } {
  const value = env().RESUME_BUCKET;
  if (!value) throw safeError('Private resume storage is not configured.', 503, 'resume_storage_unavailable');
  return value;
}
function assertMutableRequest(request: Request): void {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  let originValue: string;
  try { originValue = origin ? new URL(origin).origin : ''; } catch { originValue = ''; }
  const configured = [env().BASE_URL, ...(env().FRONTEND_ORIGIN || '').split(',')].filter(Boolean).map((value) => new URL(String(value)).origin);
  if (!originValue || (fetchSite && !['same-origin', 'same-site'].includes(fetchSite)) || ![new URL(request.url).origin, ...configured].includes(originValue)) {
    throw safeError('Cross-site mutable resume requests are forbidden.', 403, 'csrf_rejected');
  }
}
export async function resumeSession(request: Request): Promise<ScanSession> {
  const value = await getSession(request);
  if (!value) throw safeError('Session expired.', 401, 'session_expired');
  return scanSession(value);
}
async function ownerRow(table: string, id: string, session: Session): Promise<Row> {
  const [where, bind] = ownerWhere(session);
  const row = await db().prepare(`SELECT * FROM ${table} WHERE id = ? AND ${where}`).bind(id, bind).first<Row>();
  if (!row) {
    const exists = await db().prepare(`SELECT id FROM ${table} WHERE id = ?`).bind(id).first();
    throw safeError(exists ? 'This resource belongs to another account.' : 'Resource not found.', exists ? 403 : 404, exists ? 'forbidden' : 'not_found');
  }
  return row;
}
type IdempotencyLease = { scope: string; key: string; requestHash: string; leaseToken: string };

async function withIdempotency<T extends Row>(scope: string, key: string | null, body: string, run: (assertLeaseOwner: () => Promise<void>, lease: IdempotencyLease) => Promise<T>): Promise<T> {
  if (!key || key.length < 8 || key.length > 255) throw safeError('Idempotency-Key header required.', 400, 'idempotency_key_required');
  const hash = await sha256(new TextEncoder().encode(body));
  const claimedAt = nowIso();
  const leaseToken = generateId('lease');
  const claimed = await db().prepare(
    'INSERT INTO resume_idempotency_keys (scope, key, request_hash, lease_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(scope, key) DO NOTHING',
  ).bind(scope, key, hash, leaseToken, claimedAt, claimedAt).run();
  if (!claimed.meta?.changes) {
    const existing = await db().prepare('SELECT request_hash, response_json, updated_at, lease_token, status FROM resume_idempotency_keys WHERE scope = ? AND key = ?').bind(scope, key).first<Row>();
    if (!existing || existing.request_hash !== hash) throw safeError('Idempotency key was reused for a different request.', 409, 'idempotency_mismatch');
    if (existing.response_json) return JSON.parse(String(existing.response_json)) as T;
    if (Number(existing.status || 0) === 520) throw safeError('This export needs server-side resolution before it can be retried.', 409, 'idempotency_resolution_required');
    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
    const recovered = await db().prepare('UPDATE resume_idempotency_keys SET lease_token = ?, updated_at = ? WHERE scope = ? AND key = ? AND response_json IS NULL AND lease_token IS ? AND updated_at < ?')
      .bind(leaseToken, claimedAt, scope, key, existing.lease_token ?? null, staleBefore).run();
    if (!recovered.meta?.changes) throw safeError('The original request is still processing.', 409, 'idempotency_in_progress');
  }
  const assertLeaseOwner = async (): Promise<void> => {
    const renewed = await db().prepare('UPDATE resume_idempotency_keys SET updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
      .bind(nowIso(), scope, key, hash, leaseToken).run();
    if (!renewed.meta?.changes) throw safeError('This request was superseded by a newer retry.', 409, 'idempotency_lease_lost');
  };
  try {
    await assertLeaseOwner();
    const response = await run(assertLeaseOwner, { scope, key: String(key), requestHash: hash, leaseToken });
    const responseJson = JSON.stringify(response);
    const finalized = await db().prepare('UPDATE resume_idempotency_keys SET status = 200, response_json = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
      .bind(responseJson, nowIso(), scope, key, hash, leaseToken).run();
    if (!finalized.meta?.changes) {
      // Scan persistence may finalize the same lease inside its D1 batch so analysis
      // rows and replay state commit atomically. Accept only that exact response.
      const current = await db().prepare('SELECT request_hash, response_json FROM resume_idempotency_keys WHERE scope = ? AND key = ?').bind(scope, key).first<Row>();
      if (current?.request_hash === hash && current.response_json === responseJson) return JSON.parse(responseJson) as T;
      throw safeError('This request was superseded before completion.', 409, 'idempotency_lease_lost');
    }
    return response;
  } catch (error) {
    // Only the current owner may release an unfinished claim; superseded workers cannot erase a newer lease.
    if (!(error && typeof error === 'object' && 'preserveIdempotency' in error)) {
      await db().prepare('DELETE FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL AND status IS NULL')
        .bind(scope, key, hash, leaseToken).run();
    }
    throw error;
  }
}
const bucketKey = (s:ScanSession) => s.allowance || subject(s);
async function usage(session: ScanSession): Promise<void> {
  if(session.allowance){
    if(!session.period) await db().prepare('INSERT OR IGNORE INTO career_free_month VALUES(?,?)').bind(session.allowance,session.userId).run();
    return;
  }
  await db().prepare("INSERT INTO resume_usage_ledger (subject_key, updated_at) VALUES (?, ?) ON CONFLICT(subject_key) DO NOTHING").bind(subject(session), nowIso()).run();
}
async function usageRow(session: Session): Promise<Row> {
  await usage(session);
  return (await db().prepare('SELECT * FROM resume_usage_ledger WHERE subject_key = ?').bind(bucketKey(session)).first<Row>()) || {};
}
function quotaDto(row: Row): Row {
  const atsScansUsed = Number(row.ats_scans_used || 0);
  return {
    anonymousScans: { used: Number(row.anonymous_scans_used || 0), limit: 1 },
    atsScans: { used: atsScansUsed, limit: Number(row.scan_cap ?? 4) },
    // Deprecated v2.2 compatibility fields. New clients must use atsScans.
    roleSlots: { used: Math.min(1, atsScansUsed), limit: 1 },
    rescans: { used: Math.max(0, atsScansUsed - 1), limit: 3 },
    tailoring: { used: Number(row.tailoring_used || 0), limit: Number(row.tailor_cap ?? 3) },
    exports: { used: Number(row.exports_used || 0), limit: Number(row.export_cap ?? 5) },
    entitlementStatus: Number(row.access_hold || 0) ? 'revoked' : String(row.entitlement_status || 'none'),
  };
}
async function requireActivePack(session: ScanSession): Promise<void> {
  if(session.allowance && !session.period) throw safeError('Career Pro is required.',403,'entitlement_revoked');
  const ledger = await db().prepare('SELECT entitlement_status,access_hold FROM resume_usage_ledger WHERE subject_key = ?').bind(bucketKey(session)).first<Row>();
  if (ledger?.entitlement_status !== 'active' || Number(ledger.access_hold || 0) !== 0) throw safeError('Your Resume Pack is not active.', 403, 'entitlement_revoked');
}

type ResumeScanAllocation = { paid: boolean; usage: Row; subjectKey: string; lease?: IdempotencyLease };

export async function consumeResumeScanAllowance(session: Session, lease?: IdempotencyLease): Promise<ResumeScanAllocation> {
  await usage(session);
  const now = nowIso();
  const key = bucketKey(session);
  const existingReservation = lease
    ? await db().prepare('SELECT status FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL').bind(lease.scope, lease.key, lease.requestHash, lease.leaseToken).first<Row>()
    : null;
  const ledger = await db().prepare('SELECT entitlement_status,scan_cap,access_hold FROM resume_usage_ledger WHERE subject_key = ?').bind(key).first<Row>();
  if (phaseThree() && Number(ledger?.access_hold)) throw safeError('Credits need review.',403,'entitlement_revoked');
  const paid = existingReservation?.status === 103 || (existingReservation?.status !== 102 && ledger?.entitlement_status === 'active' && !Number(ledger.access_hold || 0));
  const field = paid ? 'ats_scans_used' : 'anonymous_scans_used';
  const allocation: ResumeScanAllocation = { paid, usage: {}, subjectKey: key, lease };
  const finish = async (): Promise<ResumeScanAllocation> => {
    try {
      const usageRowValue = await usageRow(session);
      if (Number(usageRowValue[field] || 0) < 1) throw safeError('The scan reservation is missing its quota debit.', 500, 'quota_reservation_inconsistent');
      allocation.usage = quotaDto(usageRowValue);
      return allocation;
    } catch (error) {
      try {
        await releaseResumeScanAllowance(allocation);
      } catch (rollbackError) {
        if (error instanceof Error) Object.assign(error, { quotaCompensationFailed: true, quotaCompensationCause: rollbackError });
      }
      throw error;
    }
  };
  if (existingReservation?.status === 102 || existingReservation?.status === 103) return finish();

  const limit = paid ? Number(ledger?.scan_cap ?? 4) : 1;
  if (lease) {
    const reservationStatus = paid ? 103 : 102;
    const reserved = await db().batch([
      env().DB.prepare(`UPDATE resume_idempotency_keys SET status = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL AND status IS NULL AND EXISTS (SELECT 1 FROM resume_usage_ledger WHERE subject_key = ? AND ${field} < ?${paid ? " AND entitlement_status = 'active' AND access_hold=0" : ''})`)
        .bind(reservationStatus, now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, key, limit),
      env().DB.prepare(`UPDATE resume_usage_ledger SET ${field} = ${field} + 1, updated_at = ? WHERE subject_key = ? AND ${field} < ?${paid ? " AND entitlement_status = 'active' AND access_hold=0" : ''} AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)`)
        .bind(now, key, limit, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
    ]);
    if (!reserved[0]?.meta?.changes || !reserved[1]?.meta?.changes) {
      const currentLease = await db().prepare('SELECT status FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL').bind(lease.scope, lease.key, lease.requestHash, lease.leaseToken).first<Row>();
      if (!currentLease) throw safeError('This request lost its idempotency lease before quota reservation.', 409, 'idempotency_lease_lost');
      throw safeError(paid ? 'Your Pack ATS scan allowance is exhausted.' : 'The anonymous scan allowance is exhausted.', 403, 'quota_exhausted');
    }
  } else {
    const result = await db().prepare(`UPDATE resume_usage_ledger SET ${field} = ${field} + 1, updated_at = ? WHERE subject_key = ? AND ${field} < ?${paid ? " AND entitlement_status = 'active' AND access_hold=0" : ''}`).bind(now, key, limit).run();
    if (!result.meta?.changes) throw safeError(paid ? 'Your Pack ATS scan allowance is exhausted.' : 'The anonymous scan allowance is exhausted.', 403, 'quota_exhausted');
  }
  return finish();
}

export async function releaseResumeScanAllowance(allocation: Pick<ResumeScanAllocation, 'paid' | 'subjectKey' | 'lease'>): Promise<void> {
  const field = allocation.paid ? 'ats_scans_used' : 'anonymous_scans_used';
  if (allocation.lease) {
    const lease = allocation.lease;
    const reservationStatus = allocation.paid ? 103 : 102;
    // Transfer reservation state back to NULL and decrement quota in one D1 batch.
    // Both writes require the exact lease token, so a superseded Worker cannot refund
    // the reservation after a retry has taken ownership.
    const released = await db().batch([
      env().DB.prepare(`UPDATE resume_idempotency_keys SET status = NULL, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL AND EXISTS (SELECT 1 FROM resume_usage_ledger WHERE subject_key = ? AND ${field} > 0)`)
        .bind(nowIso(), lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus, allocation.subjectKey),
      env().DB.prepare(`UPDATE resume_usage_ledger SET ${field} = ${field} - 1, updated_at = ? WHERE subject_key = ? AND ${field} > 0 AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status IS NULL AND response_json IS NULL)`)
        .bind(nowIso(), allocation.subjectKey, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
    ]);
    if (released[0]?.meta?.changes && released[1]?.meta?.changes) return;
    throw safeError('Resume scan allowance compensation lost reservation ownership.', 409, 'quota_compensation_lease_lost');
  }
  const result = await db().prepare(`UPDATE resume_usage_ledger SET ${field} = ${field} - 1, updated_at = ? WHERE subject_key = ? AND ${field} > 0`)
    .bind(nowIso(), allocation.subjectKey).run();
  if (result.meta?.changes) return;
  throw safeError('Resume scan allowance compensation did not update a ledger row.', 500, 'quota_compensation_failed');
}

export async function withResumeScanAllowance<T>(session: Session, run: (allocation: ResumeScanAllocation) => Promise<T>, lease?: IdempotencyLease): Promise<T> {
  const allocation = await consumeResumeScanAllowance(session, lease);
  try {
    return await run(allocation);
  } catch (error) {
    try {
      await releaseResumeScanAllowance(allocation);
    } catch (rollbackError) {
      // Preserve the triggering persistence failure for callers while marking that
      // the compensating write also needs operator reconciliation.
      if (error instanceof Error) Object.assign(error, { quotaCompensationFailed: true, quotaCompensationCause: rollbackError });
    }
    throw error;
  }
}

export async function claimAnonymousResumeResources(session: Session, userId: string): Promise<void> {
  if (session.userId) return;
  const now = nowIso();
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const scanScope = `${subject(session)}:scan`;
  // The first transactional write is guarded by a live unfinished scan lease. Stale
  // leases use the same five-minute recovery window as withIdempotency so an
  // abandoned Worker cannot permanently prevent OAuth ownership recovery.
  const claimed = await db().batch([
    env().DB.prepare('UPDATE sessions SET user_id = ?, expires_at = 0 WHERE id = ? AND user_id IS NULL AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?)').bind(userId, session.id, scanScope, staleBefore),
    env().DB.prepare('UPDATE resume_documents SET owner_user_id = ?, updated_at = ? WHERE owner_session_id = ? AND owner_user_id IS NULL AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?)').bind(userId, now, session.id, session.id, userId, scanScope, staleBefore),
    env().DB.prepare('UPDATE analyses SET owner_user_id = ?, updated_at = ? WHERE owner_session_id = ? AND owner_user_id IS NULL AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?)').bind(userId, now, session.id, session.id, userId, scanScope, staleBefore),
    // Status 102/103 is an atomic anonymous/paid quota reservation owned by the
    // scan lease. Cancel a stale reservation only when no analysis was persisted;
    // status NULL means the Worker died before debit and must not alter prior usage.
    env().DB.prepare("UPDATE resume_usage_ledger SET anonymous_scans_used = CASE WHEN EXISTS (SELECT 1 FROM resume_idempotency_keys k WHERE k.scope = ? AND k.status = 102 AND k.response_json IS NULL AND k.updated_at < ? AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.owner_session_id = ? AND a.created_at >= k.created_at)) THEN MAX(0, anonymous_scans_used - 1) ELSE anonymous_scans_used END, ats_scans_used = CASE WHEN EXISTS (SELECT 1 FROM resume_idempotency_keys k WHERE k.scope = ? AND k.status = 103 AND k.response_json IS NULL AND k.updated_at < ? AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.owner_session_id = ? AND a.created_at >= k.created_at)) THEN MAX(0, ats_scans_used - 1) ELSE ats_scans_used END, updated_at = ? WHERE subject_key = ? AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND EXISTS (SELECT 1 FROM resume_idempotency_keys k WHERE k.scope = ? AND k.status IN (102, 103) AND k.response_json IS NULL AND k.updated_at < ? AND NOT EXISTS (SELECT 1 FROM analyses a WHERE a.owner_session_id = ? AND a.created_at >= k.created_at))").bind(scanScope, staleBefore, session.id, scanScope, staleBefore, session.id, now, `session:${session.id}`, session.id, userId, scanScope, staleBefore, session.id),
    env().DB.prepare("UPDATE orders SET user_id = ?, session_id = NULL, updated_at = ? WHERE plan = 'resume' AND session_id = ? AND user_id IS NULL AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?)").bind(userId, now, session.id, session.id, userId, scanScope, staleBefore),
    env().DB.prepare("INSERT INTO resume_usage_ledger (subject_key, anonymous_scans_used, role_slots_used, tailoring_used, rescans_used, exports_used, entitlement_status, updated_at, ats_scans_used) SELECT ?, anonymous_scans_used, role_slots_used, tailoring_used, rescans_used, exports_used, CASE WHEN EXISTS (SELECT 1 FROM orders WHERE plan IN ('resume','report_to_resume_addon') AND user_id = ? AND entitlement = 'active') THEN 'active' ELSE 'none' END, ?, ats_scans_used FROM resume_usage_ledger WHERE subject_key = ? AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?) ON CONFLICT(subject_key) DO UPDATE SET anonymous_scans_used = MIN(1, resume_usage_ledger.anonymous_scans_used + excluded.anonymous_scans_used), ats_scans_used = resume_usage_ledger.ats_scans_used, role_slots_used = resume_usage_ledger.role_slots_used + excluded.role_slots_used, rescans_used = resume_usage_ledger.rescans_used + excluded.rescans_used, tailoring_used = resume_usage_ledger.tailoring_used, exports_used = resume_usage_ledger.exports_used, entitlement_status = resume_usage_ledger.entitlement_status, updated_at = excluded.updated_at").bind(`user:${userId}`, userId, now, `session:${session.id}`, session.id, userId, scanScope, staleBefore),
    env().DB.prepare('DELETE FROM resume_usage_ledger WHERE subject_key = ? AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?) AND NOT EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at >= ?)').bind(`session:${session.id}`, session.id, userId, scanScope, staleBefore),
    env().DB.prepare('DELETE FROM resume_idempotency_keys WHERE scope = ? AND response_json IS NULL AND updated_at < ? AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id = ?)').bind(scanScope, staleBefore, session.id, userId),
  ]);
  if (claimed[0]?.meta?.changes) return;
  const current = await db().prepare('SELECT user_id FROM sessions WHERE id = ?').bind(session.id).first<Row>();
  if (current?.user_id === userId) return;
  throw safeError('An anonymous resume scan is still processing. Retry sign-in after it finishes.', 409, 'resume_claim_in_progress');
}

export async function createUpload(request: Request): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const rawLength = request.headers.get('content-length');
  const contentLength = rawLength ? Number(rawLength) : NaN;
  if (!Number.isFinite(contentLength)) throw safeError('Content-Length is required for resume uploads.', 411, 'content_length_required');
  if (contentLength > RESUME_MAX_BYTES + 1_048_576) {
    throw safeError('The file must be 10 MB or smaller.', 413, 'invalid_file');
  }
  const [where, bind] = ownerWhere(session);
  const outstanding = await db().prepare(`SELECT COUNT(*) AS count FROM resume_documents WHERE ${where} AND status IN ('upload_ready','uploading','quarantined','parsing')`).bind(bind).first<Row>();
  if (Number(outstanding?.count || 0) >= 3) throw safeError('Too many outstanding resume uploads.', 429, 'upload_outstanding_limit');
  const recent = await db().prepare('SELECT COUNT(*) AS count FROM resume_upload_events WHERE subject_key = ? AND created_at > ?').bind(subject(session), new Date(Date.now() - 60_000).toISOString()).first<Row>();
  if (Number(recent?.count || 0) >= 10) throw safeError('Too many uploads at once. Please wait a minute and retry.', 429, 'upload_rate_limited');
  const form = await request.formData();
  const file = form.get('resume');
  if (!(file instanceof File)) throw safeError('resume file is required.', 400, 'invalid_file');
  const bytes = await file.arrayBuffer();
  let inspection;
  try {
    inspection = inspectResumeUpload(file.name, file.type, new Uint8Array(bytes), bytes.byteLength);
  } catch (error) {
    throw safeError(error instanceof Error ? error.message : 'Invalid resume file.', 400, 'invalid_file');
  }
  const checksum = await sha256(bytes);
  return withIdempotency(`${subject(session)}:upload`, request.headers.get('Idempotency-Key'), `${file.name}:${file.type}:${bytes.byteLength}:${checksum}`, async (assertLeaseOwner) => {
    await assertLeaseOwner();
    const id = generateId('resume_doc');
    const r2Key = `resume/quarantine/${id}`;
    await bucket().put(r2Key, bytes, { httpMetadata: { contentType: inspection.detectedMime }, customMetadata: { checksum } });
    try {
      const now = nowIso();
      await db().batch([
        env().DB.prepare(`INSERT INTO resume_documents (id, owner_session_id, owner_user_id, r2_key, original_name, declared_mime, detected_mime, size_bytes, sha256, status, delete_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'quarantined', ?, ?, ?)`)
          .bind(id, session.id, session.userId, r2Key, file.name, file.type, inspection.detectedMime, bytes.byteLength, checksum, futureIso(RETENTION_DAYS), now, now),
        env().DB.prepare('INSERT INTO resume_upload_events (id, subject_key, created_at) VALUES (?, ?, ?)').bind(generateId('upload_evt'), subject(session), now),
      ]);
      return { id, status: 'quarantined', checksum, maxBytes: RESUME_MAX_BYTES };
    } catch (error) {
      await bucket().delete(r2Key);
      throw error;
    }
  });
}

export async function completeUpload(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const document = await ownerRow('resume_documents', id, session);
  if (document.status === 'deleted') throw safeError('This document was deleted.', 410, 'deleted');
  const body = await request.json().catch(() => ({})) as { checksum?: string };
  if (!body.checksum || body.checksum !== document.sha256) throw safeError('Upload checksum does not match.', 409, 'checksum_mismatch');
  return withIdempotency(`${subject(session)}:complete:${id}`, request.headers.get('Idempotency-Key'), JSON.stringify(body), async (assertLeaseOwner) => {
    await assertLeaseOwner();
    const jobId = generateId('parse');
    const now = nowIso();
    await db().batch([
      env().DB.prepare("UPDATE resume_documents SET status = 'parsing', safe_error_code = NULL, updated_at = ? WHERE id = ? AND status IN ('quarantined','parse_failed')").bind(now, id),
      env().DB.prepare("INSERT INTO parse_jobs (id, document_id, status, parser_version, created_at, updated_at) VALUES (?, ?, 'parsing', 'local-v3.0', ?, ?)").bind(jobId, id, now, now),
    ]);
    try {
      const object = await bucket().get(String(document.r2_key));
      if (!object) throw new Error('source_object_missing');
      const bytes = new Uint8Array(await object.arrayBuffer());
      const parsed = document.detected_mime === 'application/pdf'
        ? await extractPdfText(bytes)
        : { text: extractDocxText(bytes), pageCount: 1 };
      const completed = nowIso();
      await db().batch([
        env().DB.prepare("UPDATE resume_documents SET status = 'parsed', parser_version = 'local-v3.0', parsed_text = ?, parsed_text_bytes = ?, page_count = ?, safe_error_code = NULL, updated_at = ? WHERE id = ?")
          .bind(parsed.text, new TextEncoder().encode(parsed.text).byteLength, parsed.pageCount, completed, id),
        env().DB.prepare("UPDATE parse_jobs SET status = 'ready', safe_error_code = NULL, updated_at = ? WHERE id = ?").bind(completed, jobId),
      ]);
      return { id: jobId, documentId: id, status: 'ready', parserVersion: 'local-v3.0', pageCount: parsed.pageCount };
    } catch (error) {
      const code = error instanceof Error ? error.message.replace(/[^a-z0-9_]/gi, '_').slice(0, 80) : 'parse_failed';
      const failed = nowIso();
      await db().batch([
        env().DB.prepare("UPDATE resume_documents SET status = 'parse_failed', safe_error_code = ?, updated_at = ? WHERE id = ?").bind(code, failed, id),
        env().DB.prepare("UPDATE parse_jobs SET status = 'failed', safe_error_code = ?, updated_at = ? WHERE id = ?").bind(code, failed, jobId),
      ]);
      throw safeError('The resume could not be parsed locally.', 422, code || 'parse_failed');
    }
  });
}

export async function getParseJob(request: Request, id: string): Promise<Row> {
  const session = await resumeSession(request);
  const row = await db().prepare(`SELECT p.* FROM parse_jobs p JOIN resume_documents d ON d.id = p.document_id WHERE p.id = ? AND ${ownerWhere(session)[0]}`).bind(id, ownerWhere(session)[1]).first<Row>();
  if (!row) throw safeError('Parse job not found.', 404, 'not_found');
  return { id: row.id, documentId: row.document_id, status: row.status, code: row.safe_error_code || undefined };
}

// A role label is optional. Never derive a job title from the applicant's own resume.
function explicitJobTitle(jd: string) {
  return jd.match(/^\s*(?:job title|position|role|title)\s*:\s*([^\r\n<>@]{2,80})\s*$/im)?.[1]?.trim();
}

export async function createScan(request: Request): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const body = await request.json().catch(() => ({})) as { documentId?: string; recheckOf?: string; jobDescription?: string };
  if (!body.documentId) throw safeError('documentId is required; upload and complete first.', 400, 'document_id_required');
  if ((body.jobDescription?.length || 0) > 50_000) throw safeError('Job description is too large.', 413, 'job_description_too_large');
  const doc = await ownerRow('resume_documents', body.documentId, session);
  if (doc.status === 'deleted') throw safeError('This document was deleted.', 410, 'deleted');
  if (doc.status !== 'parsed' || !doc.parsed_text) throw safeError('Document parsing did not complete safely.', 409, 'parse_not_ready');
  const original = phaseThree() && body.recheckOf ? await ownerRow('analyses',body.recheckOf,session) : null;
  if(original){
    if(!['no_jd_result','jd_mapped_result','scan_ready'].includes(String(original.status)) || !(Date.parse(String(original.delete_at))>Date.now())) throw safeError('Original scan unavailable.',410,'deleted');
    if(Number(original.requires_pack)) await requireActivePack(session);
    if(body.jobDescription) throw safeError('Use a new scan to change jobs.',409,'target_locked');
  }
  return withIdempotency(`${subject(session)}:scan`, request.headers.get('Idempotency-Key'), JSON.stringify(body), async (assertLeaseOwner, lease) => {
    await assertLeaseOwner();
    if (phaseThree()) {
      // Throttle rapid submissions, including repeated requests against one uploaded file.
      // Exact-key retries return earlier, before any expensive analysis.
      const [where, owner] = ownerWhere(session);
      const burst = await db().prepare(`SELECT count(*) AS n FROM analyses WHERE ${where} AND created_at > ?`)
        .bind(owner, new Date(Date.now() - 60_000).toISOString()).first<Row>();
      if (Number(burst?.n || 0) >= 20) throw safeError('Too many requests at once. Please wait a minute and retry.',429,'rate_limited');
    }
    const run = async (allocation: ResumeScanAllocation) => {
      const prior = original && await db().prepare('SELECT encrypted_text FROM job_descriptions WHERE scan_id=?').bind(original.id).first<Row>();
      if(original && original.status==='jd_mapped_result' && !prior?.encrypted_text) throw safeError('This job is no longer available.',410,'target_missing');
      const retainUntil = original ? String(original.delete_at) : futureIso(RETENTION_DAYS);
      const id = generateId('scan');
      const now = nowIso();
      const jd = original ? String(prior?.encrypted_text || '') : body.jobDescription?.trim() || '';
      let base = '', fingerprint: string|null=null;
      if(original){
        if((await recheckInfo(String(original.id))).child)
          throw safeError('Recheck the original scan.',409,'recheck_unavailable');
        const [where,owner]=ownerWhere(session);
        const source=await db().prepare("SELECT parsed_text FROM resume_documents WHERE id=? AND "+where+
          " AND status='parsed' AND sha256=? AND delete_at>?").bind(original.document_id,owner,original.source_checksum,now).first();
        if(!source?.parsed_text || !(Date.parse(String(doc.delete_at))>Date.now()))
          throw safeError('The original or revised text is no longer available.',410,'source_unavailable');
        base=String(source.parsed_text);
        const current=String(doc.parsed_text);
        if(sameResume(base,current))return {id:original.id,status:original.status,reused:true,message:'Same resume text as the original.'};
        fingerprint=await sha256(new TextEncoder().encode(JSON.stringify([original.id,jd,canonicalResume(current)])));
        const saved=await db().prepare('SELECT a.* FROM career_rechecks r JOIN analyses a ON a.id=r.result_id WHERE r.original=? AND r.content_hash=? AND a.id IN (SELECT id FROM analyses WHERE '+where+') AND a.delete_at>? AND a.status=?')
          .bind(original.id,fingerprint,owner,now,original.status).first();
        if(saved && Number(saved.requires_pack)===Number(original.requires_pack))
          return {id:saved.id,status:saved.status,reused:true,message:'This revision has already been checked.'};
      }
      const mapped = jd ? mapEvidence(String(doc.parsed_text), jd) : { requirements: [], evidence: [] };
      const diagnostic = { ...buildDiagnostic(String(doc.parsed_text)), jobTitle: explicitJobTitle(jd), requirements: mapped.requirements,
        ...(base ? {revision:revisionDelta(base,String(doc.parsed_text))} : {}) };
      const response = { id, status: jd ? 'jd_mapped_result' : 'no_jd_result', diagnostic, evidence: mapped.evidence.map((item) => ({ requirementId: item.requirementId, resumeSpanIds: item.spanIds, state: item.state, rationale: item.rationale })), usage: allocation.usage, lineage: { scanId: id, documentId: body.documentId } };
      const reservationStatus = original || phaseThree() ? null : allocation.paid ? 103 : 102;
      const legacyOnly = original ? !!Number(original.requires_pack) : !phaseThree() && allocation.paid;
      const leaseGuard = 'EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status IS ? AND response_json IS NULL)';
      const guard = original ? ` AND EXISTS (SELECT 1 FROM analyses a WHERE a.id=? AND a.status=? AND a.delete_at>? AND a.${ownerWhere(session)[0]})
         AND NOT EXISTS (SELECT 1 FROM career_rechecks WHERE result_id=?)
         AND NOT EXISTS (SELECT 1 FROM career_rechecks WHERE original=? AND content_hash=?)` : '';
      const params = original ? [original.id,original.status,now,ownerWhere(session)[1],original.id,original.id,fingerprint] : [];
      const analysisInsert = session.userId
        ? env().DB.prepare(`INSERT INTO analyses (id, document_id, owner_session_id, owner_user_id, status, diagnostic_json, rules_version, source_checksum, requires_pack, delete_at, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${leaseGuard}${guard}`)
          .bind(id, body.documentId, session.id, session.userId, jd ? 'jd_mapped_result' : 'no_jd_result', JSON.stringify(diagnostic), ATS_RULES, doc.sha256, legacyOnly ? 1 : 0, retainUntil, now, now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus,...params)
        : env().DB.prepare(`INSERT INTO analyses (id, document_id, owner_session_id, owner_user_id, status, diagnostic_json, rules_version, source_checksum, requires_pack, delete_at, created_at, updated_at) SELECT ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${leaseGuard} AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND user_id IS NULL AND expires_at > ?)${guard}`)
          .bind(id, body.documentId, session.id, jd ? 'jd_mapped_result' : 'no_jd_result', JSON.stringify(diagnostic), ATS_RULES, doc.sha256, legacyOnly ? 1 : 0, retainUntil, now, now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus, session.id, Math.floor(Date.now() / 1000),...params);
      // D1 batch is one transaction: the analysis graph and exact-key replay response
      // commit together, closing the crash window between persistence and finalization.
      const persisted = await db().batch([
        analysisInsert,
        ...(original ? [env().DB.prepare(`INSERT INTO career_rechecks(result_id,original,created,previous_score,content_hash)
        SELECT ?,id,unixepoch(),CASE WHEN rules_version=? AND json_valid(diagnostic_json) THEN json_extract(diagnostic_json,'$.score') END,? FROM analyses WHERE id=? AND EXISTS(SELECT 1 FROM analyses WHERE id=?)`).bind(id,ATS_RULES,fingerprint,original.id,id)] : []),
        ...(jd ? [env().DB.prepare('INSERT INTO job_descriptions (id, scan_id, encrypted_text, normalized_hash, requirements_json, delete_at, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM analyses WHERE id = ?)')
          .bind(generateId('jd'), id, jd, await sha256(new TextEncoder().encode(jd)), JSON.stringify(mapped.requirements), retainUntil, now, id)] : []),
        ...mapped.evidence.map((item) => env().DB.prepare('INSERT INTO evidence_mappings (id, analysis_id, jd_requirement_id, resume_span_ids, state, rationale, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM analyses WHERE id = ?)')
          .bind(generateId('ev'), id, item.requirementId, JSON.stringify(item.spanIds), item.state, item.rationale, now, id)),
        env().DB.prepare('UPDATE resume_idempotency_keys SET status = 200, response_json = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status IS ? AND response_json IS NULL AND EXISTS (SELECT 1 FROM analyses WHERE id = ?)')
          .bind(JSON.stringify(response), now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus, id),
      ]);
      if(original && !persisted[0]?.meta?.changes) throw safeError('Recheck unavailable. Reopen your original scan.',409,'recheck_unavailable');
      if (!persisted[0]?.meta?.changes) throw safeError('The session or idempotency lease changed while this scan was processing. Retry the exact request.', 409, 'session_claimed');
      if (!persisted.at(-1)?.meta?.changes) throw safeError('The scan result could not be finalized atomically.', 500, 'scan_finalization_failed');
      return response;
    };
    if (phaseThree()) {
      // Basic checks never reserve or spend paid credits. Use the same lease and atomic save.
      const usage = await db().prepare('SELECT * FROM resume_usage_ledger WHERE subject_key=?').bind(bucketKey(session)).first<Row>();
      return run({paid:false,subjectKey:subject(session),usage:quotaDto(usage || {})});
    }
    return withResumeScanAllowance(session,run,lease);
  });
}

export async function getScan(request: Request, id: string): Promise<Row> {
  const session = await resumeSession(request); const scan = await ownerRow('analyses', id, session);
  if (scan.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  if (Number(scan.requires_pack) === 1) await requireActivePack(session);
  if (phaseThree() && scan.delete_at && Date.parse(String(scan.delete_at))<=Date.now()) throw safeError('Scan expired.',410,'deleted');
  // Only the private review requests selected quotes. Full text remains on demand. Older scans may
  // outlive their source. A missing original must not hide the saved diagnosis.
  const part = new URL(request.url).searchParams.get('source');
  if (part !== null) {
    const unavailable = () => safeError('Source no longer available.', 410, 'source_unavailable');
    if (!['scan_ready','no_jd_result','jd_mapped_result'].includes(String(scan.status)) ||
        !(Date.parse(String(scan.delete_at)) > Date.now())) throw unavailable();
    const [where, owner] = ownerWhere(session);
    const source = part === 'resume' || part === 'review'
      ? await db().prepare("SELECT parsed_text AS text FROM resume_documents WHERE id = ? AND " + where +
          " AND status='parsed' AND delete_at > ? AND sha256 = ?")
        .bind(scan.document_id, owner, nowIso(), scan.source_checksum).first<Row>()
      : part === 'job' && scan.status === 'jd_mapped_result'
        ? await db().prepare('SELECT encrypted_text AS text FROM job_descriptions WHERE scan_id = ? AND delete_at > ? LIMIT 1')
          .bind(id, nowIso()).first<Row>()
        : null;
    if (typeof source?.text !== 'string' || !source.text.trim()) throw unavailable();
    if (part === 'review') {
      if (scan.status !== 'jd_mapped_result') return {id,...buildReview(source.text)};
      const job = await db().prepare('SELECT encrypted_text AS text FROM job_descriptions WHERE scan_id=? AND delete_at>? LIMIT 1')
        .bind(id,nowIso()).first<Row>();
      if (typeof job?.text !== 'string') return {id,...buildReview(source.text)};
      const requirements = JSON.parse(String(scan.diagnostic_json)).requirements ?? [];
      const terms = new Map<string,string>();
      for (const r of requirements) if (typeof r?.term==='string') terms.set(r.id,r.term);
      const refs=await db().prepare('SELECT jd_requirement_id,resume_span_ids FROM evidence_mappings WHERE analysis_id=?').bind(id).all<Row>();
      const matches=refs.results.map(row=>{
        const id=String(row.jd_requirement_id);
        return {id,term:terms.get(id)||'',spans:JSON.parse(String(row.resume_span_ids||'[]'))};
      });
      return {id,...buildReview(source.text,job.text,matches)};
    }
    return {id, text:source.text};
  }
  const evidence = await db().prepare('SELECT id, jd_requirement_id, resume_span_ids, state, rationale FROM evidence_mappings WHERE analysis_id = ?').bind(id).all<Row>();
  return { id, ...(phaseThree()?{recheck: await recheckInfo(id)}:{}), status: scan.status, diagnostic: JSON.parse(String(scan.diagnostic_json)), evidence: evidence.results.map((row) => ({ id: row.id, requirementId: row.jd_requirement_id, resumeSpanIds: JSON.parse(String(row.resume_span_ids || '[]')), state: row.state, rationale: row.rationale })), usage: quotaDto(await usageRow(session)), lineage: { scanId: id, documentId: scan.document_id } };
}

export async function addJobDescription(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const body = await request.json().catch(() => ({})) as { jobDescription?: unknown };
  if (typeof body.jobDescription !== 'string' || !body.jobDescription.trim()) throw safeError('A job description is required.', 400, 'job_description_required');
  const jobDescription = body.jobDescription.trim();
  if (jobDescription.length > 50_000) throw safeError('Job description is too large.', 413, 'job_description_too_large');
  const scan = await ownerRow('analyses', id, session);
  if (scan.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  const canAttach = phaseThree() && !Number(scan.requires_pack) && scan.status==='no_jd_result' && Date.parse(String(scan.delete_at))>Date.now();
  if (phaseThree() && !(Date.parse(String(scan.delete_at))>Date.now())) throw safeError('Scan expired.',410,'deleted');
  if (phaseThree() && (await recheckInfo(id)).child) throw safeError('Add a job to the original scan.',409,'target_locked');
  return withIdempotency(`${subject(session)}:scan:${id}:job-description`, request.headers.get('Idempotency-Key'), JSON.stringify({ jobDescription }), async (assertLeaseOwner) => {
    await assertLeaseOwner();
    if (!canAttach) await requireActivePack(session);
    const existing = await db().prepare('SELECT id, normalized_hash FROM job_descriptions WHERE scan_id = ? LIMIT 1').bind(id).first<Row>();
    if (existing && (canAttach || session.period)) throw safeError('Start a new scan for a different job.',409,'target_locked');
    if (existing) {
      const generated = await db().prepare('SELECT id FROM suggestions WHERE analysis_id = ? LIMIT 1').bind(id).first<Row>();
      if (generated) throw safeError('The target cannot be replaced after suggestions have been generated.', 409, 'tailoring_already_generated');
    }
    const source = await db().prepare('SELECT parsed_text FROM resume_documents WHERE id = ?').bind(scan.document_id).first<Row>();
    if (!source?.parsed_text) throw safeError('The parsed resume is no longer available.', 409, 'resume_source_missing');
    const mapped = mapEvidence(String(source.parsed_text), jobDescription);
    // Attaching a job must not rewrite the original score with a different formula.
    const saved=JSON.parse(String(scan.diagnostic_json||'{}'));
    const diagnostic = { ...saved, jobTitle: explicitJobTitle(jobDescription), requirements: mapped.requirements };
    const normalizedHash = await sha256(new TextEncoder().encode(jobDescription));
    const jdId = generateId('jd');
    const now = nowIso();
    const [ownerSql, ownerId] = ownerWhere(session);
    if (existing) {
      if (existing.normalized_hash === normalizedHash) return { ...(await getTailoring(request, id)), targetChanged: false };
      await assertLeaseOwner();
      const replaced = await db().batch([
        env().DB.prepare('DELETE FROM evidence_mappings WHERE analysis_id = ? AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)').bind(id, id),
        env().DB.prepare('UPDATE job_descriptions SET encrypted_text = ?, normalized_hash = ?, requirements_json = ? WHERE id = ? AND scan_id = ? AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)')
          .bind(jobDescription, normalizedHash, JSON.stringify(mapped.requirements), existing.id, id, id),
        env().DB.prepare("DELETE FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND status = 200 AND json_valid(response_json) AND json_extract(response_json, '$.outcome') IN ('needs_more_detail', 'already_matched')")
          .bind(`resume:tailor-generation:${id}`, `single-generation:${id}`),
        ...mapped.evidence.map((item) => env().DB.prepare('INSERT INTO evidence_mappings (id, analysis_id, jd_requirement_id, resume_span_ids, state, rationale, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND normalized_hash = ?) AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)')
          .bind(generateId('ev'), id, item.requirementId, JSON.stringify(item.spanIds), item.state, item.rationale, now, existing.id, normalizedHash, id)),
        env().DB.prepare("UPDATE analyses SET status = 'jd_mapped_result', diagnostic_json = ?, updated_at = ? WHERE id = ? AND status <> 'deleted' AND EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND normalized_hash = ?) AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)")
          .bind(JSON.stringify(diagnostic), now, id, existing.id, normalizedHash, id),
      ]);
      if (!replaced[1]?.meta?.changes) throw safeError('The target changed or suggestions were generated before it could be replaced.', 409, 'scan_state_changed');
      await assertLeaseOwner();
      return { ...(await getTailoring(request, id)), targetChanged: true };
    }
    const persisted = await db().batch([
      env().DB.prepare(`INSERT INTO job_descriptions (id, scan_id, encrypted_text, normalized_hash, requirements_json, delete_at, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM analyses WHERE id = ? AND status <> 'deleted' AND ${ownerSql}) AND (${canAttach ? "EXISTS(SELECT 1 FROM analyses WHERE id=? AND requires_pack=0 AND status='no_jd_result')" : "EXISTS (SELECT 1 FROM resume_usage_ledger WHERE subject_key = ? AND entitlement_status = 'active' AND access_hold=0)"}) AND NOT EXISTS (SELECT 1 FROM job_descriptions WHERE scan_id = ?)`)
        .bind(jdId, id, jobDescription, normalizedHash, JSON.stringify(mapped.requirements), canAttach ? scan.delete_at : futureIso(RETENTION_DAYS), now, id, ownerId, canAttach ? id : bucketKey(session), id),
      ...mapped.evidence.map((item) => env().DB.prepare('INSERT INTO evidence_mappings (id, analysis_id, jd_requirement_id, resume_span_ids, state, rationale, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM job_descriptions WHERE id = ?)')
        .bind(generateId('ev'), id, item.requirementId, JSON.stringify(item.spanIds), item.state, item.rationale, now, jdId)),
      env().DB.prepare("UPDATE analyses SET status = 'jd_mapped_result', diagnostic_json = ?, updated_at = ? WHERE id = ? AND status <> 'deleted' AND EXISTS (SELECT 1 FROM job_descriptions WHERE id = ?)")
        .bind(JSON.stringify(diagnostic), now, id, jdId),
    ]);
    if (!persisted[0]?.meta?.changes) {
      const winner = await db().prepare('SELECT normalized_hash FROM job_descriptions WHERE scan_id = ? LIMIT 1').bind(id).first<Row>();
      if (winner?.normalized_hash !== normalizedHash) throw safeError('This scan changed before the job description could be saved. Reload and review the current target.', 409, 'scan_state_changed');
    }
    await assertLeaseOwner();
    if(canAttach) return {id,scanId:id,status:'not_started',suggestions:[],targetChanged:true};
    return { ...(await getTailoring(request, id)), targetChanged: true };
  });
}

export async function deleteScan(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  if (new URL(request.url).searchParams.get('confirm') !== 'true') throw safeError('confirm=true is required.', 400, 'confirmation_required');
  return withIdempotency(`${subject(session)}:delete:${id}`, request.headers.get('Idempotency-Key'), 'confirm=true', async (assertLeaseOwner) => {
    await assertLeaseOwner();
    const scan = await ownerRow('analyses', id, session);
    if (scan.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
    const exporting = await db().prepare("SELECT id FROM exports WHERE analysis_id = ? AND status = 'queued'").bind(id).first();
    if (exporting) throw safeError('An export is in progress.', 409, 'export_in_progress');
    const hold = await db().prepare("SELECT id FROM resume_audit_logs WHERE ((resource_type = 'analysis' AND resource_id = ?) OR (resource_type = 'document' AND resource_id = ?)) AND action = 'legal_hold'").bind(id, scan.document_id).first();
    if (hold) throw safeError('Deletion is blocked by legal hold.', 409, 'legal_hold');
    const document = await ownerRow('resume_documents', String(scan.document_id), session);
    const exportRows = await db().prepare('SELECT r2_key FROM exports WHERE analysis_id = ?').bind(id).all<Row>();
    const sibling = await db().prepare("SELECT id FROM analyses WHERE document_id = ? AND id <> ? AND status <> 'deleted' LIMIT 1").bind(scan.document_id, id).first();
    const keys = [...exportRows.results.map((row) => String(row.r2_key)), ...(!sibling && document.r2_key ? [String(document.r2_key)] : [])];
    const job = generateId('delete');
    const now = nowIso();
    await db().batch([
      ...keys.map((key) => env().DB.prepare("INSERT INTO resume_object_deletions (r2_key, resource_type, resource_id, status, created_at) VALUES (?, 'analysis', ?, 'queued', ?) ON CONFLICT(r2_key) DO NOTHING").bind(key, id, now)),
      env().DB.prepare("UPDATE exports SET status = 'revoked', revoked_at = ? WHERE analysis_id = ?").bind(now, id),
      env().DB.prepare("UPDATE versions SET status = 'deleted', content_text = '' WHERE analysis_id = ?").bind(id),
      env().DB.prepare("UPDATE analyses SET owner_session_id = NULL, owner_user_id = NULL, anonymous_scan_key_hash = NULL, status = 'deleted', diagnostic_json = '{}', source_checksum = '', updated_at = ? WHERE id = ?").bind(now, id),
      env().DB.prepare('DELETE FROM job_descriptions WHERE scan_id = ?').bind(id),
      env().DB.prepare('DELETE FROM evidence_mappings WHERE analysis_id = ?').bind(id),
      env().DB.prepare('DELETE FROM suggestions WHERE analysis_id = ?').bind(id),
      env().DB.prepare('DELETE FROM exports WHERE analysis_id = ?').bind(id),
      env().DB.prepare('DELETE FROM versions WHERE analysis_id = ?').bind(id),
      ...(!sibling ? [
        env().DB.prepare('DELETE FROM parse_jobs WHERE document_id = ?').bind(scan.document_id),
        env().DB.prepare("UPDATE resume_documents SET owner_session_id = NULL, owner_user_id = NULL, anonymous_scan_key_hash = NULL, r2_key = ?, original_name = '[deleted]', declared_mime = 'application/octet-stream', detected_mime = NULL, size_bytes = 1, sha256 = '', parsed_text = NULL, parsed_text_bytes = NULL, status = 'deleted', safe_error_code = NULL, updated_at = ? WHERE id = ?").bind(`deleted/${scan.document_id}`, now, scan.document_id),
      ] : []),
      env().DB.prepare("INSERT INTO deletion_jobs (id, analysis_id, status, requested_by, created_at) VALUES (?, ?, 'queued', ?, ?)").bind(job, id, session.userId ? 'authenticated' : 'anonymous', now),
    ]);
    let complete = true;
    for (const key of keys) {
      try {
        await bucket().delete(key);
        await db().prepare("UPDATE resume_object_deletions SET status = 'completed', attempts = attempts + 1, completed_at = ? WHERE r2_key = ?").bind(nowIso(), key).run();
      } catch {
        complete = false;
        await db().prepare('UPDATE resume_object_deletions SET attempts = attempts + 1 WHERE r2_key = ?').bind(key).run();
      }
    }
    if (complete) await db().prepare("UPDATE deletion_jobs SET status = 'completed', completed_at = ? WHERE id = ?").bind(nowIso(), job).run();
    return { id: job, scanId: id, status: complete ? 'completed' : 'queued' };
  });
}

function suggestionDto(row: Row, requirementLabels = new Map<string, string>()): Row {
  const requirementIds = JSON.parse(String(row.jd_requirement_ids || '[]')) as string[];
  return { id: row.id, sourceSpanIds: JSON.parse(String(row.source_span_ids || '[]')), requirementIds, requirementLabels: requirementIds.map((requirementId) => requirementLabels.get(requirementId) || requirementId), sourceText: row.source_text, proposedText: row.proposed_text, rationale: row.rationale, decision: row.decision };
}
async function requirementLabelsFor(scanId: string): Promise<Map<string, string>> {
  const row = await db().prepare('SELECT requirements_json FROM job_descriptions WHERE scan_id = ?').bind(scanId).first<Row>();
  try {
    const requirements = JSON.parse(String(row?.requirements_json || '[]')) as Array<{ id?: unknown; term?: unknown }>;
    return new Map(requirements.flatMap((requirement) => typeof requirement.id === 'string' && typeof requirement.term === 'string' ? [[requirement.id, requirement.term] as const] : []));
  } catch { return new Map(); }
}
async function persistTailoringGenerationDiagnostics(scanId: string, jdHash: string, diagnostics: ResumeTailoringGenerationDiagnostics): Promise<void> {
  const recordedAt = nowIso();
  const privacySafe = JSON.stringify({ ...diagnostics, recordedAt });
  await db().prepare("UPDATE analyses SET diagnostic_json = json_set(CASE WHEN json_valid(diagnostic_json) THEN diagnostic_json ELSE '{}' END, '$.tailoringGeneration', json(?)), updated_at = ? WHERE id = ? AND status <> 'deleted' AND EXISTS (SELECT 1 FROM job_descriptions WHERE scan_id = ? AND normalized_hash = ?) AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)")
    .bind(privacySafe, recordedAt, scanId, scanId, jdHash, scanId).run();
}
async function requirementResultsFor(scanId: string, requirementLabels: Map<string, string>): Promise<{ matchedRequirements: Row[]; evidenceGaps: Array<{ id: string; label: string; rationale: string; state: 'missing_evidence' | 'ambiguous' }>; actionableEvidenceGaps: ReturnType<typeof buildActionableEvidenceGaps> }> {
  const result = await db().prepare("SELECT id, jd_requirement_id, state, rationale FROM evidence_mappings WHERE analysis_id = ? AND state IN ('supported', 'missing_evidence', 'ambiguous') ORDER BY created_at").bind(scanId).all<Row>();
  const toResult = (row: Row) => ({
    id: String(row.jd_requirement_id || row.id),
    label: requirementLabels.get(String(row.jd_requirement_id)) || String(row.jd_requirement_id),
    rationale: String(row.rationale || 'No supporting resume evidence was found.'),
  });
  const evidenceGaps = result.results.filter((row) => row.state === 'missing_evidence' || row.state === 'ambiguous').map((row) => ({ ...toResult(row), state: row.state as 'missing_evidence' | 'ambiguous' }));
  return {
    matchedRequirements: result.results.filter((row) => row.state === 'supported').map(toResult),
    evidenceGaps,
    actionableEvidenceGaps: buildActionableEvidenceGaps(evidenceGaps),
  };
}
export async function getTailoring(request: Request, id: string): Promise<Row> {
  const session = await resumeSession(request); const scan = await ownerRow('analyses', id, session);
  if (scan.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  await requireActivePack(session);
  const suggestions = await db().prepare('SELECT id, source_span_ids, jd_requirement_ids, source_text, proposed_text, rationale, decision, policy_version FROM suggestions WHERE analysis_id = ?').bind(id).all<Row>();
  const version = await db().prepare('SELECT id FROM versions WHERE analysis_id = ? ORDER BY created_at DESC LIMIT 1').bind(id).first<Row>();
  const aiGenerated = suggestions.results.some((row) => String(row.policy_version || '').startsWith('deepseek-'));
  const requirementLabels = await requirementLabelsFor(id);
  const { matchedRequirements, evidenceGaps, actionableEvidenceGaps } = await requirementResultsFor(id, requirementLabels);
  const source = await db().prepare('SELECT original_name, parsed_text FROM resume_documents WHERE id = ?').bind(scan.document_id).first<Row>();
  const jd = await db().prepare('SELECT id, normalized_hash FROM job_descriptions WHERE scan_id = ? LIMIT 1').bind(id).first<Row>();
  const currentUsage = await usageRow(session);
  const outcome = !suggestions.results.length && !version && jd ? tailoringOutcomeFor(scan.diagnostic_json, jd.normalized_hash) : undefined;
  const status = tailoringStatusFor(Boolean(suggestions.results.length || version), outcome, Number(currentUsage.tailoring_used || 0), Number(currentUsage.tailor_cap ?? 3));
  return { id: `tailor:${id}`, scanId: id, status, ...(outcome ? { outcome } : {}), suggestions: suggestions.results.map((row) => suggestionDto(row, requirementLabels)), matchedRequirements, evidenceGaps: outcome === 'needs_more_detail' ? actionableEvidenceGaps : evidenceGaps, versionId: version?.id || null, ...(aiGenerated ? { generation: { provider: 'DeepSeek', model: 'deepseek-v4-pro', validated: true } } : {}), inputs: { resume: source?.parsed_text ? 'ready' : 'missing', jobDescription: jd ? 'ready' : 'missing' }, context: { fileName: source?.original_name || null }, usage: quotaDto(currentUsage), lineage: { scanId: id, versionId: version?.id || null } };
}

export async function tailor(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const scan = await ownerRow('analyses', id, session);
  if (scan.status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  await requireActivePack(session);
  const callerKey = request.headers.get('Idempotency-Key');
  if (!callerKey || callerKey.length < 8 || callerKey.length > 255) throw safeError('Idempotency-Key header required.', 400, 'idempotency_key_required');
  const currentJd = await db().prepare('SELECT normalized_hash FROM job_descriptions WHERE scan_id = ? LIMIT 1').bind(id).first<Row>();
  if (currentJd && tailoringOutcomeFor(scan.diagnostic_json, currentJd.normalized_hash)) return getTailoring(request, id);
  const generationScope = `resume:tailor-generation:${id}`;
  const generationKey = `single-generation:${id}`;
  await db().prepare(DELETE_STALE_TAILORING_GENERATION_REPLAY_SQL).bind(generationScope, generationKey, id, id).run();
  return withIdempotency(generationScope, generationKey, '{}', async (assertLeaseOwner, lease) => {
    await assertLeaseOwner();
    const existing = await db().prepare('SELECT id, source_span_ids, jd_requirement_ids, source_text, proposed_text, rationale, decision, policy_version FROM suggestions WHERE analysis_id = ?').bind(id).all<Row>();
    const existingVersion = await db().prepare("SELECT id FROM versions WHERE analysis_id = ? AND status <> 'deleted' ORDER BY created_at LIMIT 1").bind(id).first<Row>();
    if (existing.results.length || existingVersion) {
      const aiGenerated = existing.results.some((row) => String(row.policy_version || '').startsWith('deepseek-'));
      const requirementLabels = await requirementLabelsFor(id);
      const { matchedRequirements, evidenceGaps } = await requirementResultsFor(id, requirementLabels);
      return { id: `tailor:${id}`, scanId: id, status: 'ready', suggestions: existing.results.map((row) => suggestionDto(row, requirementLabels)), matchedRequirements, evidenceGaps, versionId: existingVersion?.id || null, ...(aiGenerated ? { generation: { provider: 'DeepSeek', model: 'deepseek-v4-pro', validated: true } } : {}), usage: quotaDto(await usageRow(session)), lineage: { scanId: id, versionId: existingVersion?.id || null } };
    }
    const preflightUsage = await usageRow(session);
    if (Number(preflightUsage.tailoring_used || 0) >= Number(preflightUsage.tailor_cap ?? 3)) {
      return { id: `tailor:${id}`, scanId: id, status: 'quota_exhausted', suggestions: [], versionId: null, usage: quotaDto(preflightUsage), lineage: { scanId: id, versionId: null } };
    }
    const source = await db().prepare('SELECT d.parsed_text FROM resume_documents d WHERE d.id = ?').bind(scan.document_id).first<Row>();
    const jd = await db().prepare('SELECT id, encrypted_text, normalized_hash, requirements_json FROM job_descriptions WHERE scan_id = ?').bind(id).first<Row>();
    if (!source?.parsed_text || !jd?.encrypted_text) throw safeError('A parsed resume and job description are required.', 409, 'tailoring_source_missing');
    let evidenceRequirements: Array<{ id: string; term: string }>;
    try {
      const parsed = JSON.parse(String(jd.requirements_json || '[]')) as Array<{ id?: unknown; term?: unknown }>;
      evidenceRequirements = parsed.flatMap((requirement) => typeof requirement.id === 'string' && typeof requirement.term === 'string' ? [{ id: requirement.id, term: requirement.term }] : []);
    } catch { evidenceRequirements = []; }
    const evidenceRows = await db().prepare("SELECT jd_requirement_id, resume_span_ids, state FROM evidence_mappings WHERE analysis_id = ? AND state = 'supported' ORDER BY created_at").bind(id).all<Row>();
    const evidenceMappings = evidenceRows.results.flatMap((row) => {
      try {
        const spanIds = JSON.parse(String(row.resume_span_ids || '[]')) as unknown;
        return typeof row.jd_requirement_id === 'string' && Array.isArray(spanIds) && spanIds.every((spanId) => typeof spanId === 'string')
          ? [{ requirementId: row.jd_requirement_id, spanIds: spanIds as string[], state: String(row.state) }]
          : [];
      } catch { return []; }
    });
    const tailoringInput = buildEvidenceMappedResumeTailoringInput(String(source.parsed_text), evidenceRequirements, evidenceMappings);
    let generation;
    try {
      generation = await generateResumeTailoringResult(tailoringInput, env());
    } catch (error) {
      const code = error instanceof Error ? error.message : 'resume_ai_provider_unavailable';
      throw safeError('AI tailoring is temporarily unavailable. Your allowance was not used.', 503, code === 'resume_ai_invalid_response' ? code : 'resume_ai_provider_unavailable');
    }
    const generated = generation.suggestions;
    await assertLeaseOwner();
    if (!generated.length) {
      await persistTailoringGenerationDiagnostics(id, String(jd.normalized_hash), generation.diagnostics);
      throw safeError('We could not generate a validated draft. Your allowance was not used.', 503, 'resume_ai_no_safe_suggestions');
    }
    const requirementIdsByTerm = new Map(evidenceRequirements.map((requirement) => [requirement.term.toLowerCase(), requirement.id]));
    const rows = generated.map((proposal) => ({
      id: generateId('sug'),
      sourceSpanIds: [proposal.sourceSpanId],
      requirementIds: proposal.requirementTerms.flatMap((term) => requirementIdsByTerm.get(term) || []),
      requirementLabels: proposal.requirementTerms,
      sourceText: proposal.sourceText,
      proposedText: proposal.proposedText,
      rationale: `${proposal.rationale} Evidence and factual-claim checks passed.`,
    }));
    const now = nowIso();
    const versionId = generateId('ver');
    const contentHash = await sha256(new TextEncoder().encode(String(source.parsed_text)));
    const reservationStatus = 105;
    const persisted = await db().batch([
      env().DB.prepare("UPDATE resume_idempotency_keys SET status = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status IS NULL AND response_json IS NULL AND EXISTS (SELECT 1 FROM resume_usage_ledger WHERE subject_key = ? AND tailoring_used < tailor_cap AND entitlement_status = 'active' AND access_hold=0) AND EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND scan_id = ? AND normalized_hash = ?)")
        .bind(reservationStatus, now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, bucketKey(session), jd.id, id, jd.normalized_hash),
      env().DB.prepare("UPDATE resume_usage_ledger SET tailoring_used = tailoring_used + 1, updated_at = ? WHERE subject_key = ? AND tailoring_used < tailor_cap AND entitlement_status = 'active' AND access_hold=0 AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)")
        .bind(now, bucketKey(session), lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
      env().DB.prepare("UPDATE analyses SET diagnostic_json = json_set(CASE WHEN json_valid(diagnostic_json) THEN diagnostic_json ELSE '{}' END, '$.tailoringGeneration', json(?)), updated_at = ? WHERE id = ? AND status <> 'deleted' AND EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND scan_id = ? AND normalized_hash = ?) AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)")
        .bind(JSON.stringify({ ...generation.diagnostics, recordedAt: now }), now, id, jd.id, id, jd.normalized_hash, id),
      ...rows.map((proposal) => env().DB.prepare("INSERT INTO suggestions (id, analysis_id, source_span_ids, jd_requirement_ids, source_text, proposed_text, rationale, decision, policy_version, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, 'proposed', ?, ? WHERE EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND scan_id = ? AND normalized_hash = ?) AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)")
        .bind(proposal.id, id, JSON.stringify(proposal.sourceSpanIds), JSON.stringify(proposal.requirementIds), proposal.sourceText, proposal.proposedText, proposal.rationale, TAILORING_POLICY_VERSION, now, jd.id, id, jd.normalized_hash, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus)),
      env().DB.prepare("INSERT INTO versions (id, analysis_id, content_hash, content_text, accepted_count, status, created_at, updated_at) SELECT ?, ?, ?, ?, 0, 'version_ready', ?, ? WHERE EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND scan_id = ? AND normalized_hash = ?) AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)")
        .bind(versionId, id, contentHash, source.parsed_text, now, now, jd.id, id, jd.normalized_hash, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
    ]);
    if (persisted.some((result) => !result.meta?.changes)) throw safeError('The target or allowance changed while suggestions were being generated. Your allowance was not used.', 409, 'scan_state_changed');
    const quota = quotaDto(await usageRow(session));
    const { matchedRequirements, evidenceGaps } = await requirementResultsFor(id, new Map(evidenceRequirements.map((requirement) => [requirement.id, requirement.term])));
    return { id: `tailor:${id}`, scanId: id, status: 'ready', suggestions: rows.map((row) => ({ ...row, decision: 'proposed' })), matchedRequirements, evidenceGaps, versionId, generation: { provider: 'DeepSeek', model: 'deepseek-v4-pro', validated: true }, usage: quota, lineage: { scanId: id, versionId } };
  });
}

export async function decideSuggestion(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const body = await request.json().catch(() => ({})) as { decision?: string };
  if (!['accept', 'reject'].includes(body.decision || '')) throw safeError('decision must be accept or reject.', 400, 'invalid_decision');
  await requireActivePack(session);
  return withIdempotency(`${subject(session)}:suggestion:${id}`, request.headers.get('Idempotency-Key'), JSON.stringify(body), async (assertLeaseOwner) => {
    await assertLeaseOwner();
    const row = await db().prepare(`SELECT s.*, a.document_id, a.owner_session_id, a.owner_user_id FROM suggestions s JOIN analyses a ON a.id = s.analysis_id WHERE s.id = ? AND ${ownerWhere(session)[0]}`).bind(id, ownerWhere(session)[1]).first<Row>();
    if (!row) throw safeError('Suggestion not found.', 404, 'not_found');
    if (row.decision !== 'proposed') throw safeError('Suggestion was already decided.', 409, 'already_decided');
    const decision = body.decision === 'accept' ? 'accepted' : 'rejected';
    const decidedAt = nowIso();
    const result = await db().prepare("UPDATE suggestions SET decision = ?, decided_at = ? WHERE id = ? AND decision = 'proposed'").bind(decision, decidedAt, id).run();
    if (!result.meta?.changes) throw safeError('Suggestion was already decided.', 409, 'already_decided');
    try {
      const all = await db().prepare('SELECT id, source_span_ids, jd_requirement_ids, source_text, proposed_text, rationale, decision FROM suggestions WHERE analysis_id = ? ORDER BY created_at').bind(row.analysis_id).all<Row>();
      const source = await db().prepare('SELECT parsed_text FROM resume_documents WHERE id = ?').bind(row.document_id).first<Row>();
      if (!source?.parsed_text) throw new Error('version_source_missing');
      const content = renderAcceptedVersion(String(source.parsed_text), all.results.map((item) => ({ ...suggestionDto(item), decision: String(item.decision) })) as unknown as Array<PipelineSuggestion & { decision: string }>);
      const versionId = generateId('ver');
      const parent = await db().prepare('SELECT id FROM versions WHERE analysis_id = ? ORDER BY created_at DESC LIMIT 1').bind(row.analysis_id).first<Row>();
      const acceptedCount = all.results.filter((item) => item.decision === 'accepted').length;
      await db().prepare("INSERT INTO versions (id, analysis_id, parent_version_id, content_hash, content_text, accepted_count, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'version_ready', ?, ?)")
        .bind(versionId, row.analysis_id, parent?.id || null, await sha256(new TextEncoder().encode(content)), content, acceptedCount, decidedAt, decidedAt).run();
      return { id, decision, versionId, acceptedCount, lineage: { scanId: row.analysis_id, versionId } };
    } catch (error) {
      await db().prepare("UPDATE suggestions SET decision = 'proposed', decided_at = NULL WHERE id = ? AND decision = ? AND decided_at = ?").bind(id, decision, decidedAt).run();
      throw error;
    }
  });
}

export async function getVersion(request: Request, id: string): Promise<Row> {
  const session = await resumeSession(request);
  const [ownerClause, ownerId] = session.userId
    ? ['a.owner_user_id = ?', session.userId]
    : ['a.owner_session_id = ? AND a.owner_user_id IS NULL', session.id];
  const row = await db().prepare(`SELECT v.*, a.owner_session_id, a.owner_user_id, a.status AS scan_status, d.parsed_text AS source_text FROM versions v JOIN analyses a ON a.id = v.analysis_id JOIN resume_documents d ON d.id = a.document_id WHERE v.id = ? AND ${ownerClause}`).bind(id, ownerId).first<Row>();
  if (!row) throw safeError('Version not found.', 404, 'not_found'); if (row.scan_status === 'deleted' || row.status === 'deleted') throw safeError('This version was deleted.', 410, 'deleted');
  await requireActivePack(session);
  return { id, scanId: row.analysis_id, status: row.status, sourceText: String(row.source_text), acceptedText: String(row.content_text), acceptedCount: Number(row.accepted_count), contentHash: row.content_hash, usage: quotaDto(await usageRow(session)), lineage: { scanId: row.analysis_id, versionId: id } };
}

export async function rescanVersion(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const row = await db().prepare(`SELECT v.*, a.owner_session_id, a.owner_user_id, a.status AS scan_status FROM versions v JOIN analyses a ON a.id = v.analysis_id WHERE v.id = ? AND ${ownerWhere(session)[0]}`).bind(id, ownerWhere(session)[1]).first<Row>();
  if (!row) throw safeError('Version not found.', 404, 'not_found');
  if (row.scan_status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  await requireActivePack(session);
  if(phaseThree()){
    const original=await ownerRow('analyses',String(row.analysis_id),session);
    if(row.status==='deleted'||!(Date.parse(String(original.delete_at))>Date.now()))
      throw safeError('This version is unavailable.',410,'deleted');
    const [where,owner]=ownerWhere(session);
    const doc=await db().prepare("SELECT parsed_text FROM resume_documents WHERE id=? AND "+where+" AND status='parsed' AND delete_at>?").bind(original.document_id,owner,nowIso()).first();
    if(!doc?.parsed_text)throw safeError('The original text is unavailable.',410,'source_unavailable');
    if(sameResume(String(doc.parsed_text),String(row.content_text))||row.status==='rescanned')
      return {id,scanId:row.analysis_id,status:'rescanned',reused:true,diagnostic:buildDiagnostic(String(row.content_text)),usage:quotaDto(await usageRow(session)),lineage:{scanId:row.analysis_id,versionId:id}};
  }
  if(phaseThree()){
    return withIdempotency(`${subject(session)}:pro-rescan:${id}`,request.headers.get('Idempotency-Key'),String(row.content_hash), async (owner) => {
      await owner();
      const result = await db().prepare(`INSERT OR IGNORE INTO career_rechecks(result_id,original,created,version_id,content_hash)
        SELECT ?,?,unixepoch(),?,? WHERE EXISTS(SELECT 1 FROM resume_usage_ledger
          WHERE subject_key=? AND entitlement_status='active' AND access_hold=0)
          AND (?=0 OR EXISTS(SELECT 1 FROM career_active WHERE ledger=?))`)
        .bind(generateId('recheck'),row.analysis_id,id,row.content_hash,bucketKey(session),session.period?1:0,bucketKey(session)).run();
      if(!result.meta?.changes && !await db().prepare('SELECT 1 FROM career_rechecks WHERE version_id=? AND content_hash=?').bind(id,row.content_hash).first()) throw safeError('This version is unavailable.',403,'entitlement_revoked');
      return {id,scanId:row.analysis_id,status:'rescanned',diagnostic:buildDiagnostic(String(row.content_text)),usage:quotaDto(await usageRow(session)),lineage:{scanId:row.analysis_id,versionId:id}};
    });
  }
  return withIdempotency(`${subject(session)}:rescan:${id}`, request.headers.get('Idempotency-Key'), '{}', async (assertLeaseOwner, lease) => {
    await assertLeaseOwner();
    const reservationStatus = 104;
    const existing = await db().prepare('SELECT status FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
      .bind(lease.scope, lease.key, lease.requestHash, lease.leaseToken).first<Row>();
    if (existing?.status !== reservationStatus) {
      const reservedAt = nowIso();
      const reserved = await db().batch([
        env().DB.prepare("UPDATE resume_idempotency_keys SET status = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status IS NULL AND response_json IS NULL AND EXISTS (SELECT 1 FROM resume_usage_ledger WHERE subject_key = ? AND ats_scans_used < scan_cap AND entitlement_status = 'active' AND access_hold=0)")
          .bind(reservationStatus, reservedAt, lease.scope, lease.key, lease.requestHash, lease.leaseToken, subject(session)),
        env().DB.prepare("UPDATE resume_usage_ledger SET ats_scans_used = ats_scans_used + 1, updated_at = ? WHERE subject_key = ? AND ats_scans_used < scan_cap AND entitlement_status = 'active' AND access_hold=0 AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)")
          .bind(reservedAt, subject(session), lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
      ]);
      if (!reserved[0]?.meta?.changes || !reserved[1]?.meta?.changes) {
        const currentLease = await db().prepare('SELECT status FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL').bind(lease.scope, lease.key, lease.requestHash, lease.leaseToken).first<Row>();
        if (!currentLease) throw safeError('This request lost its idempotency lease before quota reservation.', 409, 'idempotency_lease_lost');
        throw safeError('Your Pack ATS scan allowance is exhausted.', 403, 'quota_exhausted');
      }
    }
    const diagnostic = buildDiagnostic(String(row.content_text));
    const quota = quotaDto(await usageRow(session));
    const response = { id, scanId: row.analysis_id, status: 'rescanned', diagnostic, usage: quota, lineage: { scanId: row.analysis_id, versionId: id } };
    const completedAt = nowIso();
    const persisted = await db().batch([
      env().DB.prepare("UPDATE versions SET status = 'rescanned', updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL)")
        .bind(completedAt, id, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
      env().DB.prepare('UPDATE resume_idempotency_keys SET status = 200, response_json = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND status = ? AND response_json IS NULL')
        .bind(JSON.stringify(response), completedAt, lease.scope, lease.key, lease.requestHash, lease.leaseToken, reservationStatus),
    ]);
    if (!persisted[0]?.meta?.changes || !persisted[1]?.meta?.changes) throw safeError('The rescan result could not be finalized atomically.', 500, 'rescan_finalization_failed');
    return response;
  });
}

async function exportIdentity(scope: string, key: string, requestHash: string, format: 'pdf' | 'docx'): Promise<{ exportId: string; r2Key: string }> {
  const exportId = `exp_${(await sha256(new TextEncoder().encode(`${scope}\0${key}\0${requestHash}`))).slice(0, 32)}`;
  return { exportId, r2Key: `resume/exports/${exportId}.${format}` };
}

export async function getExportStatus(request: Request, id: string): Promise<Row> {
  const session = await resumeSession(request);
  const url = new URL(request.url);
  const template = url.searchParams.get('template');
  const format = url.searchParams.get('format');
  const key = request.headers.get('Idempotency-Key');
  if (!isResumeTemplate(template) || !['pdf', 'docx'].includes(format || '')) throw safeError('Invalid export template or format.', 400, 'invalid_export');
  if (!key || key.length < 8 || key.length > 255) throw safeError('Idempotency-Key header required.', 400, 'idempotency_key_required');
  const version = await db().prepare(`SELECT v.id, v.analysis_id, a.status AS scan_status FROM versions v JOIN analyses a ON a.id = v.analysis_id WHERE v.id = ? AND ${ownerWhere(session)[0]}`)
    .bind(id, ownerWhere(session)[1]).first<Row>();
  if (!version) throw safeError('Version not found.', 404, 'not_found');
  if (version.scan_status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');

  const scope = `${subject(session)}:export:${id}`;
  const requestBody = JSON.stringify({ template, format });
  const requestHash = await sha256(new TextEncoder().encode(requestBody));
  const claim = await db().prepare('SELECT request_hash, response_json, updated_at, status FROM resume_idempotency_keys WHERE scope = ? AND key = ?')
    .bind(scope, key).first<Row>();
  if (!claim) {
    return { requestId: key, state: 'retryable', fileGenerated: false, quotaDeducted: false, retryAllowed: true, errorCode: 'export_not_started', message: 'No saved file or export use was found. This request can be retried safely.' };
  }
  if (claim.request_hash !== requestHash) throw safeError('Idempotency key was reused for a different request.', 409, 'idempotency_mismatch');

  const identity = await exportIdentity(scope, key, requestHash, format as 'pdf' | 'docx');
  const exportRow = await db().prepare('SELECT id, status, expires_at FROM exports WHERE id = ? AND version_id = ? AND analysis_id = ?')
    .bind(identity.exportId, id, version.analysis_id).first<Row>();
  let parsedResponse: Row = {};
  try { parsedResponse = claim.response_json ? JSON.parse(String(claim.response_json)) as Row : {}; }
  catch { /* A completed claim remains non-retryable even if its saved response cannot be decoded. */ }
  const claimCompleted = Number(claim.status || 0) === 200 && Boolean(claim.response_json);
  let storedObject: Awaited<ReturnType<ReturnType<typeof bucket>['get']>>;
  try { storedObject = await bucket().get(identity.r2Key); }
  catch { throw safeError('The export status could not be confirmed.', 503, 'export_status_unavailable'); }
  const fileGenerated = Boolean(storedObject);
  const quotaDeducted = Boolean(exportRow) || claimCompleted;
  if (exportRow && storedObject && exportRow.status === 'ready') {
    const expiresAt = String(exportRow.expires_at || parsedResponse.expiresAt || '');
    if (!expiresAt || Date.parse(expiresAt) <= Date.now()) {
      return {
        requestId: key, state: 'needs_support', fileGenerated: true, quotaDeducted: true, retryAllowed: false,
        errorCode: 'export_expired', message: 'The completed export has expired. Start a new export request instead of retrying this request ID.',
      };
    }
    return {
      requestId: key, state: 'ready', fileGenerated: true, quotaDeducted: true, retryAllowed: false,
      message: 'The export completed successfully.',
      result: { id: identity.exportId, status: 'ready', expiresAt, downloadUrl: `/v1/resume/exports/${identity.exportId}/download` },
    };
  }
  if (claimCompleted) {
    const expiresAt = String(parsedResponse.expiresAt || '');
    const expired = Boolean(expiresAt) && Date.parse(expiresAt) <= Date.now();
    return {
      requestId: key, state: 'needs_support', fileGenerated, quotaDeducted: true, retryAllowed: false,
      errorCode: expired ? 'export_expired' : 'export_resolution_required',
      message: expired
        ? 'The completed export has expired. Start a new export request instead of retrying this request ID.'
        : 'The completed export record cannot be reconciled automatically. Keep this request ID for support.',
    };
  }
  if (fileGenerated || quotaDeducted || Number(claim.status || 0) === 520) {
    return {
      requestId: key, state: 'needs_support', fileGenerated, quotaDeducted, retryAllowed: false,
      errorCode: 'export_resolution_required',
      message: 'The export outcome is not safe to retry automatically. Keep this request ID for support.',
    };
  }
  const retryAt = Date.parse(String(claim.updated_at || '')) + 5 * 60_000;
  const retryAfterSeconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  if (retryAfterSeconds === 0) {
    return { requestId: key, state: 'retryable', fileGenerated: false, quotaDeducted: false, retryAllowed: true, errorCode: 'export_worker_interrupted', message: 'The interrupted request can be retried safely.' };
  }
  return {
    requestId: key, state: 'processing', fileGenerated: false, quotaDeducted: false, retryAllowed: false,
    retryAfterSeconds, errorCode: 'export_status_pending',
    message: 'The original request is still within its protected processing window. Check again before retrying.',
  };
}

export async function createExport(request: Request, id: string): Promise<Row> {
  assertMutableRequest(request);
  const session = await resumeSession(request);
  const body = await request.json().catch(() => ({})) as { template?: string; format?: string };
  const template = body.template;
  if (!isResumeTemplate(template) || !['pdf','docx'].includes(body.format || '')) throw safeError('Invalid export template or format.', 400, 'invalid_export');
  const version = await db().prepare(`SELECT v.*, a.owner_session_id, a.owner_user_id, a.status AS scan_status FROM versions v JOIN analyses a ON a.id = v.analysis_id WHERE v.id = ? AND ${ownerWhere(session)[0]}`).bind(id, ownerWhere(session)[1]).first<Row>();
  if (!version) throw safeError('Version not found.', 404, 'not_found');
  if (version.scan_status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted');
  await requireActivePack(session);
  const format = body.format as 'pdf'|'docx';
  return withIdempotency(`${subject(session)}:export:${id}`, request.headers.get('Idempotency-Key'), JSON.stringify({ template, format }), async (assertLeaseOwner, lease) => {
    const preflightUsage = await usageRow(session);
    if (Number(preflightUsage.exports_used || 0) >= Number(preflightUsage.export_cap ?? 5)) throw safeError('Your export allowance is exhausted.', 403, 'quota_exhausted');
    await assertLeaseOwner();
    // A logical idempotent request always targets the same object key. If a Worker
    // stops after R2 persistence, a stale-lease retry overwrites instead of orphaning it.
    const { exportId, r2Key } = await exportIdentity(lease.scope, lease.key, lease.requestHash, format);
    const logStage = (stage: string, details: Record<string, string | number> = {}): void => {
      console.info(JSON.stringify({ event: 'resume_export_stage', stage, exportId, format, template, ...details }));
    };
    const removeStoredObject = async (stage: string): Promise<'deleted' | 'queued' | 'superseded' | 'untracked'> => {
      const renewed = await db().prepare('UPDATE resume_idempotency_keys SET updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
        .bind(nowIso(), lease.scope, lease.key, lease.requestHash, lease.leaseToken).run().catch(() => null);
      if (!renewed?.meta?.changes) {
        logStage(`${stage}_object_superseded`);
        return 'superseded';
      }
      try {
        await bucket().delete(r2Key);
        logStage(`${stage}_object_deleted`);
        return 'deleted';
      } catch {
        const frozen = await db().prepare('UPDATE resume_idempotency_keys SET status = 520, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
          .bind(nowIso(), lease.scope, lease.key, lease.requestHash, lease.leaseToken).run().catch(() => null);
        if (!frozen?.meta?.changes) {
          logStage(`${stage}_object_untracked`);
          return 'untracked';
        }
        try {
          await db().prepare("INSERT INTO resume_object_deletions (r2_key, resource_type, resource_id, status, created_at) VALUES (?, 'export', ?, 'queued', ?) ON CONFLICT(r2_key) DO NOTHING")
            .bind(r2Key, exportId, nowIso()).run();
          logStage(`${stage}_object_queued`);
          return 'queued';
        } catch {
          logStage(`${stage}_object_untracked`);
          return 'untracked';
        }
      }
    };

    let bytes: Uint8Array;
    try {
      logStage('render_started');
      bytes = format === 'pdf' ? await buildPdf(String(version.content_text), template as ResumeTemplate) : buildDocx(String(version.content_text), template as ResumeTemplate);
      logStage('render_completed', { bytes: bytes.byteLength });
    } catch {
      logStage('render_failed');
      throw safeError(`${format.toUpperCase()} rendering stopped before the file was saved. No export use was deducted.`, 503, 'export_render_failed');
    }

    await assertLeaseOwner();
    try {
      await bucket().put(r2Key, bytes, { httpMetadata: { contentType: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, customMetadata: { contentHash: String(version.content_hash) } });
      logStage('storage_completed', { bytes: bytes.byteLength });
    } catch {
      logStage('storage_failed');
      const cleanup = await removeStoredObject('storage_cleanup');
      if (cleanup === 'superseded') throw safeError('A newer worker is already recovering this request.', 409, 'idempotency_lease_lost');
      if (cleanup !== 'deleted') {
        throw Object.assign(
          safeError('The export file cleanup could not be confirmed. Do not start another export; contact support to resolve this request.', 503, 'export_storage_cleanup_uncertain'),
          { preserveIdempotency: true },
        );
      }
      throw safeError('The export file could not be saved. No export use was deducted.', 503, 'export_storage_failed');
    }

    const now = nowIso();
    const expiresAt = new Date(Date.now() + EXPORT_TTL_MINUTES * 60_000).toISOString();
    const subjectKey = bucketKey(session);
    const response = {
      id: exportId,
      versionId: id,
      scanId: version.analysis_id,
      status: 'ready',
      format,
      template,
      expiresAt,
      downloadUrl: `/v1/resume/exports/${exportId}/download`,
      lineage: { scanId: version.analysis_id, versionId: id, exportId },
    };
    const responseJson = JSON.stringify(response);
    try {
      await assertLeaseOwner();
      const results = await db().batch([
        db().prepare("INSERT INTO exports (id, version_id, analysis_id, r2_key, template, format, content_hash, status, expires_at, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ? FROM resume_usage_ledger WHERE subject_key = ? AND exports_used < export_cap AND entitlement_status = 'active' AND access_hold=0 AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL)")
          .bind(exportId, id, version.analysis_id, r2Key, template, format, version.content_hash, expiresAt, now, subjectKey, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
        db().prepare("UPDATE resume_usage_ledger SET exports_used = exports_used + 1, updated_at = ? WHERE subject_key = ? AND exports_used < export_cap AND entitlement_status = 'active' AND access_hold=0 AND EXISTS (SELECT 1 FROM exports WHERE id = ?)")
          .bind(now, subjectKey, exportId),
        db().prepare("UPDATE versions SET status = 'exported', updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM exports WHERE id = ?)")
          .bind(now, id, exportId),
        db().prepare("UPDATE resume_idempotency_keys SET status = 200, response_json = ?, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL AND EXISTS (SELECT 1 FROM exports WHERE id = ?)")
          .bind(responseJson, now, lease.scope, lease.key, lease.requestHash, lease.leaseToken, exportId),
      ]);
      if (!results.every((result) => Number(result.meta?.changes || 0) === 1)) throw new Error('export_finalization_failed');
      logStage('export_finalized');
    } catch (finalizationError) {
      if ((finalizationError as { code?: string })?.code === 'idempotency_lease_lost') {
        // A stale executor shares the deterministic object key with its replacement.
        // It must not compensate or delete the replacement's in-flight object.
        logStage('finalization_superseded');
        throw finalizationError;
      }
      let currentClaim: Row | null = null;
      try {
        currentClaim = await db().prepare('SELECT request_hash, response_json, status, lease_token FROM resume_idempotency_keys WHERE scope = ? AND key = ?')
          .bind(lease.scope, lease.key).first<Row>();
      } catch { /* Compensation below remains lease-fenced. */ }
      if (currentClaim?.response_json && currentClaim.request_hash === lease.requestHash && Number(currentClaim.status) === 200) {
        logStage('finalization_recovered');
        return JSON.parse(String(currentClaim.response_json)) as Row;
      }
      if (currentClaim && currentClaim.lease_token !== lease.leaseToken) {
        logStage('finalization_superseded');
        throw safeError('A newer worker is already recovering this request.', 409, 'idempotency_lease_lost');
      }

      let compensationConfirmed = false;
      try {
        const compensationNow = nowIso();
        const compensation = await db().batch([
          db().prepare('UPDATE resume_idempotency_keys SET updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
            .bind(compensationNow, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
          db().prepare('UPDATE resume_usage_ledger SET exports_used = exports_used - 1, updated_at = ? WHERE subject_key = ? AND exports_used > ? AND EXISTS (SELECT 1 FROM exports WHERE id = ?) AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL)')
            .bind(compensationNow, subjectKey, Number(preflightUsage.exports_used || 0), exportId, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
          db().prepare('DELETE FROM exports WHERE id = ? AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL)')
            .bind(exportId, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
          db().prepare("UPDATE versions SET status = ?, updated_at = ? WHERE id = ? AND status = 'exported' AND NOT EXISTS (SELECT 1 FROM exports WHERE version_id = ?) AND EXISTS (SELECT 1 FROM resume_idempotency_keys WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL)")
            .bind(String(version.status), compensationNow, id, id, lease.scope, lease.key, lease.requestHash, lease.leaseToken),
        ]);
        const leaseRenewed = Number(compensation[0]?.meta?.changes || 0);
        const debitReverted = Number(compensation[1]?.meta?.changes || 0);
        const exportDeleted = Number(compensation[2]?.meta?.changes || 0);
        compensationConfirmed = leaseRenewed === 1 && debitReverted === exportDeleted && [0, 1].includes(exportDeleted);
      } catch { /* The outcome is ambiguous and must stay fenced. */ }
      if (compensationConfirmed) {
        const cleanup = await removeStoredObject('finalization_cleanup');
        if (cleanup === 'deleted') {
          logStage('finalization_compensated');
          throw safeError('The export could not be finalized. No export use was deducted.', 503, 'export_finalization_failed');
        }
        if (cleanup === 'superseded') throw safeError('A newer worker is already recovering this request.', 409, 'idempotency_lease_lost');
      }
      logStage('finalization_uncertain');

      await db().prepare('UPDATE resume_idempotency_keys SET status = 520, updated_at = ? WHERE scope = ? AND key = ? AND request_hash = ? AND lease_token = ? AND response_json IS NULL')
        .bind(nowIso(), lease.scope, lease.key, lease.requestHash, lease.leaseToken).run().catch(() => undefined);
      throw Object.assign(
        safeError('The export finalization status could not be confirmed. Do not start a new export; contact support to resolve this request.', 503, 'export_finalization_uncertain'),
        { preserveIdempotency: true },
      );
    }

    return response;
  });
}

export async function downloadExport(request: Request, id: string): Promise<Response> {
  const session = await resumeSession(request); const row = await db().prepare(`SELECT e.*, a.owner_session_id, a.owner_user_id, a.status AS scan_status FROM exports e JOIN analyses a ON a.id = e.analysis_id WHERE e.id = ? AND ${ownerWhere(session)[0]}`).bind(id, ownerWhere(session)[1]).first<Row>();
  if (!row) throw safeError('Export not found.', 404, 'not_found'); if (row.scan_status === 'deleted') throw safeError('This scan was deleted.', 410, 'deleted'); if (row.status !== 'ready' || row.revoked_at || Date.parse(String(row.expires_at)) <= Date.now()) throw safeError('Export is expired or revoked.', 403, 'export_unavailable');
  if(phaseThree()) await requireActivePack(session);
  const ledger = await db().prepare("SELECT entitlement_status FROM resume_usage_ledger WHERE subject_key = ?").bind(bucketKey(session)).first<Row>(); if (ledger?.entitlement_status !== 'active') throw safeError('Pack entitlement is revoked.', 403, 'entitlement_revoked');
  const object = await bucket().get(String(row.r2_key)); if (!object) throw safeError('Export is unavailable.', 404, 'not_found'); return new Response(object.body, { headers: { 'Content-Type': row.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="resume.${row.format}"`, 'Cache-Control': 'no-store' } });
}
