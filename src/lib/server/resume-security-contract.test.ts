import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('resume backend safety contract', () => {
  const migration = read('migrations/0004_resume_canonical.sql');
  const recoveryMigration = read('migrations/0005_resume_release_recovery.sql');
  const unifiedScanMigration = read('migrations/0027_resume_pack_unified_scans.sql');
  const service = read('src/lib/server/resume.ts');
  const provider = read('src/lib/server/resume-tailoring-provider.ts');
  const reportProvider = read('src/lib/server/report-provider.ts');
  const tailoringOutcome = read('src/lib/server/resume-tailoring-outcome.ts');

  it('uses additive persistence for every PRD resume entity and audit/idempotency controls', () => {
    for (const table of ['resume_documents', 'parse_jobs', 'job_descriptions', 'analyses', 'evidence_mappings', 'suggestions', 'versions', 'exports', 'resume_usage_ledger', 'deletion_jobs', 'resume_idempotency_keys', 'resume_audit_logs']) {
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });
  it('keeps resume parsing and exports local while delegating only tailoring to the guarded DeepSeek module', () => {
    expect(service).not.toMatch(/openrouter|openai|fetch\s*\(/i);
    expect(service).toContain('generateResumeTailoringResult');
    expect(service).toContain('buildEvidenceMappedResumeTailoringInput');
    expect(reportProvider).toContain("https://api.deepseek.com");
    expect(provider).toContain('The supplied source spans come only from Supported Evidence Map rows.');
    expect(service).toContain('TAILORING_POLICY_VERSION');
    expect(tailoringOutcome).toContain("deepseek-v4-pro-grounded-v5");
    expect(service).toContain('AI tailoring is temporarily unavailable. Your allowance was not used.');
    expect(service).toContain("'resume_ai_no_safe_suggestions'");
    expect(service).toContain("'$.tailoringGeneration'");
    expect(provider).toContain('providerCandidateCount');
    expect(provider).toContain('acceptedCandidateCount');
    expect(provider).toContain('rejectionReasons');
    expect(tailoringOutcome).toContain("'$.tailoringOutcome'");
    expect(tailoringOutcome).toContain('EXISTS (');
    expect(tailoringOutcome).toContain('WHERE scan_id = ? AND normalized_hash = ?');
    expect(service).toContain('single-generation:${id}');
    expect(service).toContain('resume:tailor-generation:${id}');
    expect(service.indexOf('const preflightUsage = await usageRow(session)')).toBeLessThan(service.indexOf('generation = await generateResumeTailoringResult'));
    expect(service.indexOf('generation = await generateResumeTailoringResult')).toBeLessThan(service.indexOf('tailoring_used = tailoring_used + 1'));
    expect(service).toContain('extractPdfText');
    expect(service).toContain('extractDocxText');
    expect(service).toContain('buildPdf');
    expect(service).toContain('buildDocx');
    expect(service).not.toContain("'parser_not_configured'");
    expect(service).not.toContain("'export_renderer_not_configured'");
  });
  it('renders exports before charging quota and finalizes storage, ledger, and metadata together', () => {
    const exportStart = service.indexOf('export async function createExport');
    const exportEnd = service.indexOf('export async function downloadExport');
    const exportFlow = service.slice(exportStart, exportEnd);
    expect(exportFlow.indexOf('const bytes =')).toBeLessThan(exportFlow.indexOf('await bucket().put'));
    expect(exportFlow.indexOf('await bucket().put')).toBeLessThan(exportFlow.indexOf('exports_used = exports_used + 1'));
    expect(exportFlow).not.toContain("consume(session, 'exports_used'");
    expect(exportFlow).toContain("event: 'resume_export_stage'");
    expect(exportFlow).toContain("'export_finalization_failed'");
    expect(exportFlow).toContain("'export_finalization_uncertain'");
    expect(exportFlow).toContain('status = 520');
    expect(exportFlow).toContain('lease.scope');
    expect(exportFlow).toContain('lease.requestHash');
    expect(exportFlow).toContain('if (compensationConfirmed)');
    expect(exportFlow).toContain('resume_object_deletions');
    expect(exportFlow).toContain('await bucket().delete(r2Key)');
    expect(exportFlow).toContain('response_json = ?');
    expect(exportFlow).toContain('lease.leaseToken');
    expect(exportFlow.indexOf('response_json = ?')).toBeLessThan(exportFlow.indexOf('return response'));
  });
  it('enforces ownership, deletion/legal hold, checksum, replay, quotas and revocation server-side', () => {
    for (const marker of ['owner_user_id', 'owner_session_id', 'checksum_mismatch', 'idempotency_mismatch', 'legal_hold', 'export_in_progress', "entitlement_status = 'active'", 'consumeResumeScanAllowance', 'releaseResumeScanAllowance', 'withResumeScanAllowance', "status = 'deleted'"]) {
      expect(service).toContain(marker);
    }
    expect(service).toContain('const run = async (allocation: ResumeScanAllocation) => {');
    expect(service).toMatch(/return withResumeScanAllowance\(session,\s*run,\s*lease\);/);
  });
  it('keeps canonical nested names and rejects historical hyphenated routes', () => {
    expect(read('docs/stage07-prd-v2.2-final-v4-coverage-matrix.md')).toContain('POST /v1/resume/scans');
    expect(read('docs/stage07-prd-v2.2-final-v4-coverage-matrix.md')).not.toContain('/v1/resume-scans');
  });
  it('maps every /api/v1 resume compatibility alias to its canonical handler', () => {
    const routes = [
      ['uploads/route.ts', 'uploads/route'], ['uploads/[id]/complete/route.ts', 'uploads/[id]/complete/route'],
      ['parse-jobs/[id]/route.ts', 'parse-jobs/[id]/route'], ['scans/route.ts', 'scans/route'],
      ['scans/[id]/route.ts', 'scans/[id]/route'], ['scans/[id]/tailor/route.ts', 'scans/[id]/tailor/route'],
      ['suggestions/[id]/route.ts', 'suggestions/[id]/route'], ['versions/[id]/route.ts', 'versions/[id]/route'],
      ['versions/[id]/rescan/route.ts', 'versions/[id]/rescan/route'],
      ['versions/[id]/exports/route.ts', 'versions/[id]/exports/route'], ['exports/[id]/download/route.ts', 'exports/[id]/download/route'],
    ];
    for (const [alias, canonical] of routes) {
      expect(read(`src/app/api/v1/resume/${alias}`)).toContain(`@/app/v1/resume/${canonical}`);
    }
  });
  it('binds Resume Pack webhooks and OAuth claims to the same ledger/ownership enforcement', () => {
    const orders = read('src/lib/server/orders.ts');
    const oauthCallback = read('src/app/api/v1/auth/google/callback/route.ts');
    expect(orders).toContain('syncResumeEntitlement');
    expect(orders).toContain("entitlement_status = excluded.entitlement_status");
    expect(orders).toContain("entitlement: 'revoked'");
    expect(service).toContain('claimAnonymousResumeResources');
    expect(service).toContain("UPDATE orders SET user_id = ?, session_id = NULL");
    expect(service).toContain('.batch([');
    expect(oauthCallback).toContain('claimAnonymousResumeResources(priorSession, userId)');
  });
  it('keeps claimed paid orders after anonymous session cleanup', () => {
    expect(recoveryMigration).toContain('session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL');
    expect(recoveryMigration).toContain('PRAGMA foreign_key_check');
    expect(service).toContain("UPDATE orders SET user_id = ?, session_id = NULL");
  });
  it('fences stale idempotency owners with a unique lease token', () => {
    expect(recoveryMigration).toContain('ADD COLUMN lease_token TEXT');
    expect(service).toContain("generateId('lease')");
    expect(service).toContain('AND lease_token = ?');
    expect(service).toContain('idempotency_lease_lost');
    expect(service).toContain('await assertLeaseOwner()');
  });
  it('honors analysis and document legal holds in app and scheduled retention', () => {
    const retention = read('src/lib/server/retention.ts');
    const worker = read('worker-entry.mjs');
    for (const source of [retention, worker]) {
      expect(source).toContain("l.resource_type = 'document' AND l.resource_id = d.id");
      expect(source).toContain("l.resource_type = 'analysis'");
    }
  });
  it('replays DELETE before observing its own tombstone and retries R2 deletion with the private bucket', () => {
    const deleteStart = service.indexOf('export async function deleteScan');
    const deleteEnd = service.indexOf('function suggestionDto', deleteStart);
    const deleteService = service.slice(deleteStart, deleteEnd);
    expect(deleteService.indexOf('return withIdempotency')).toBeLessThan(deleteService.indexOf("status === 'deleted'"));
    const worker = read('worker-entry.mjs');
    expect(worker).toContain('env.RESUME_BUCKET.delete');
    expect(worker).toContain('FROM resume_object_deletions');
  });
  it('enforces four flexible Pack ATS scans without a role/JD lock', () => {
    const legal = read('src/app/[slug]/page.tsx');
    const pricing = read('src/components/PricingCards.tsx');
    expect(legal).not.toContain('one Pack role/JD slot');
    expect(pricing).toContain('4 complete ATS scans');
    expect(pricing).not.toMatch(/role\s*\/\s*JD slot/i);
    expect(service).toContain('atsScans: { used: atsScansUsed, limit: Number(row.scan_cap ?? 4) }');
    expect(service).toContain("const field = paid ? 'ats_scans_used' : 'anonymous_scans_used';");
    expect(service).toContain('const limit = paid ? Number(ledger?.scan_cap ?? 4) : 1;');
    expect(read('docs/resume-api-contract.v2.2.json')).toContain('"atsScans": 4');
    expect(unifiedScanMigration).toContain('MIN(4, role_slots_used + rescans_used)');
    expect(unifiedScanMigration).not.toMatch(/DROP\s+COLUMN/i);
  });
  it('checks renderer availability before finalizing export quota', () => {
    const exportStart = service.indexOf('export async function createExport');
    const exportEnd = service.indexOf('export async function downloadExport', exportStart);
    const exportService = service.slice(exportStart, exportEnd);
    expect(exportService.indexOf("const bytes = format === 'pdf'"))
      .toBeLessThan(exportService.indexOf('exports_used = exports_used + 1'));
    expect(exportService.indexOf('await bucket().put(r2Key'))
      .toBeLessThan(exportService.indexOf('exports_used = exports_used + 1'));
  });
  it('exposes an owner-scoped same-key export recovery query with explicit file, quota, retry, and request state', () => {
    const route = read('src/app/v1/resume/versions/[id]/exports/route.ts');
    expect(route).toContain('export async function GET');
    expect(route).toContain('getExportStatus');
    expect(service).toContain('export async function getExportStatus');
    for (const marker of ['requestId', 'fileGenerated', 'quotaDeducted', 'retryAllowed', 'request_hash']) expect(service).toContain(marker);
  });
  it('adds or replaces the JD on an ungenerated owned scan without spending another scan or tailoring use', () => {
    const start = service.indexOf('export async function addJobDescription');
    const end = service.indexOf('export async function deleteScan', start);
    const recovery = service.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(recovery).toContain('requireActivePack(session)');
    expect(recovery).toContain('INSERT INTO job_descriptions');
    expect(recovery).toContain("status <> 'deleted'");
    expect(recovery).toContain("entitlement_status = 'active'");
    expect(recovery).toContain("winner?.normalized_hash !== normalizedHash");
    expect(recovery).toContain("'scan_state_changed'");
    expect(recovery).toContain("NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)");
    expect(recovery).toContain('UPDATE job_descriptions SET encrypted_text = ?');
    expect(recovery).toContain('targetChanged: false');
    expect(recovery).toContain('targetChanged: true');
    expect(recovery).toContain('DELETE FROM evidence_mappings WHERE analysis_id = ?');
    expect(recovery).toContain("status = 'jd_mapped_result'");
    expect(recovery).not.toContain('withResumeScanAllowance');
    expect(recovery).not.toContain("consume(session, 'tailoring_used'");
    expect(read('src/app/v1/resume/scans/[id]/route.ts')).toContain('export async function PATCH');
    expect(read('src/app/api/v1/resume/scans/[id]/route.ts')).toContain('GET, PATCH, DELETE');
  });
  it('does not persist or charge generated suggestions when the target changes during the provider call', () => {
    expect(service).toContain("SELECT id, encrypted_text, normalized_hash, requirements_json FROM job_descriptions WHERE scan_id = ?");
    expect(service).toContain("WHERE EXISTS (SELECT 1 FROM job_descriptions WHERE id = ? AND scan_id = ? AND normalized_hash = ?)");
    expect(service).toContain("if (persisted.some((result) => !result.meta?.changes))");
    expect(service).toContain("tailoring_used = tailoring_used + 1");
    expect(service).toContain("const reservationStatus = 105");
    expect(service).toContain("lease_token = ? AND status = ? AND response_json IS NULL");
    expect(service.indexOf("tailoring_used = tailoring_used + 1")).toBeLessThan(service.indexOf("INSERT INTO suggestions (id, analysis_id"));
    expect(service).not.toContain("tailoring_used = MAX(0, tailoring_used - 1)");
  });
  it('qualifies version ownership against the analysis when the source document is joined', () => {
    const start = service.indexOf('export async function getVersion');
    const end = service.indexOf('export async function rescanVersion', start);
    const getVersionService = service.slice(start, end);
    expect(getVersionService).toContain('a.owner_user_id = ?');
    expect(getVersionService).toContain('a.owner_session_id = ? AND a.owner_user_id IS NULL');
  });
  it('never rebuilds a generation replay from a soft-deleted version', () => {
    const start = service.indexOf('export async function tailor');
    const end = service.indexOf('export async function decideSuggestion', start);
    const tailoring = service.slice(start, end);
    expect(tailoring).toContain("SELECT id FROM versions WHERE analysis_id = ? AND status <> 'deleted' ORDER BY created_at LIMIT 1");
  });
});
