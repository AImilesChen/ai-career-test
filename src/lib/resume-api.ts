import { ApiConfigurationError, ApiError } from './api';
import type { ResumeTemplate } from './resume-templates';

export const RESUME_MAX_BYTES = 10 * 1024 * 1024;
export const RESUME_DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type ResumeScanStatus = 'upload_ready' | 'uploading' | 'quarantined' | 'parsing' | 'parse_failed' | 'scan_ready' | 'no_jd_result' | 'jd_mapped_result' | 'delete_queued' | 'deleted' | 'entitlement_revoked';
export type EvidenceState = 'supported' | 'missing_wording' | 'missing_evidence' | 'ambiguous';
export type EvidenceItem = { id: string; label: string; state: EvidenceState; rationale: string; resumeSpanIds?: string[]; jdRequirementId?: string };
export type ResumeIssue = { id: string; priority: 'high' | 'medium' | 'low'; title: string; detail: string };
export type ResumeUsage = { anonymousScans: number; anonymousScanLimit: 1; atsScans: number; atsScanLimit: number; /** @deprecated Use atsScans. */ roleSlots?: number; /** @deprecated Use atsScanLimit. */ roleSlotLimit?: 1; tailoring: number; tailoringLimit: 3; /** @deprecated Use atsScans. */ rescans?: number; /** @deprecated Use atsScanLimit. */ rescanLimit?: 3; exports: number; exportLimit: 5 };
export type ResumeScan = { id: string; status: ResumeScanStatus; fileName?: string; jobDescriptionStatus?: 'NOT_AVAILABLE_NO_JD' | 'AVAILABLE'; jobTitle?: string; diagnosticScore?: number; issues?: ResumeIssue[]; evidence?: EvidenceItem[]; usage?: Partial<ResumeUsage>; message?: string; updatedAt?: string };
export type ResumeHealthFinding = { id: string; category: 'consistency' | 'clarity' | 'chronology' | 'duplication' | 'target_context'; severity: 'high' | 'medium' | 'low'; code: string; title: string; detail: string; evidence: string[]; source: 'deterministic' | 'ai' };
export type ResumeHealthStrength = { code: string; title: string; detail: string; evidence: string[] };
export type ResumeHealthSnapshot = { sections: string[]; metrics: { wordCount: number; bulletCount: number; quantifiedStatementCount: number; datedEntryCount: number }; highlights: string[]; strengths: ResumeHealthStrength[] };
export type ResumeHealth = { id: string; scanId: string; status: 'analyzing' | 'ready' | 'partial'; aiStatus: 'not_requested' | 'pending' | 'ready' | 'unavailable' | 'invalid'; rulesVersion: string; hasJobDescription: boolean; targetContext: { status: 'AVAILABLE' | 'NOT_AVAILABLE_NO_JD'; message: string }; summary: { total: number; high: number; medium: number; low: number }; snapshot: ResumeHealthSnapshot; findings: ResumeHealthFinding[]; updatedAt?: string };
export type TailoringSuggestion = { id: string; title: string; sourceText: string; proposedText: string; rationale: string; resumeSpanIds: string[]; jdRequirementIds: string[]; jdRequirementLabels?: string[]; decision: 'proposed' | 'accepted' | 'rejected' };
export type TailoringGeneration = { provider: 'DeepSeek'; model: string; validated: boolean };
export type TailoringEvidenceGap = { id: string; label: string; state: 'missing_evidence' | 'ambiguous'; rationale: string };
export type TailoringMatchedRequirement = { id: string; label: string; rationale: string };
export type TailoringSet = { id: string; scanId: string; status: 'not_started' | 'ready' | 'quota_exhausted' | 'entitlement_revoked'; targetChanged?: boolean; outcome?: 'needs_more_detail' | 'already_matched'; suggestions: TailoringSuggestion[]; matchedRequirements?: TailoringMatchedRequirement[]; evidenceGaps?: TailoringEvidenceGap[]; versionId?: string; generation?: TailoringGeneration; inputs?: { resume: 'ready' | 'missing'; jobDescription: 'ready' | 'missing' }; context?: { fileName?: string }; usage?: Partial<ResumeUsage> };
export type SuggestionDecision = { id: string; decision: 'accepted' | 'rejected'; versionId: string; acceptedCount: number };
export type ResumeDeletion = { id: string; scanId: string; status: 'queued' | 'completed' };
export type ResumeVersion = { id: string; scanId: string; status: 'version_ready' | 'rescanned' | 'exported' | 'entitlement_revoked'; sourceText?: string; acceptedText?: string; acceptedCount?: number; usage?: Partial<ResumeUsage> };
export type ResumeExport = { id: string; status: 'queued' | 'ready' | 'failed' | 'expired' | 'revoked'; url?: string; expiresAt?: string; message?: string };
export type ResumeExportStatus = {
  requestId: string;
  state: 'processing' | 'ready' | 'retryable' | 'needs_support';
  fileGenerated: boolean;
  quotaDeducted: boolean;
  retryAllowed: boolean;
  errorCode?: string;
  message?: string;
  retryAfterSeconds?: number;
  result?: ResumeExport;
};
export type TemplateKey = ResumeTemplate;
export type ExportFormat = 'pdf' | 'docx';

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type ErrorPayload = { error?: { code?: string; message?: string }; code?: string; message?: string };
type JsonRecord = Record<string, unknown>;

export function validateResumeFile(file: File): string | null {
  const extension = file.name.toLowerCase().split('.').pop();
  if ((extension !== 'pdf' && extension !== 'docx') || (file.type !== 'application/pdf' && file.type !== RESUME_DOCX_MIME)) return 'Choose a PDF or DOCX file.';
  if (file.size > RESUME_MAX_BYTES) return 'The file must be 10 MB or smaller.';
  if (file.size === 0) return 'The file is empty.';
  return null;
}

function normalizeBase(baseUrl: string): string { return baseUrl.trim().replace(/\/+$/, ''); }
function resolveConfiguredBase(baseUrl: string): string {
  const configured = normalizeBase(baseUrl);
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  throw new ApiConfigurationError();
}
async function parseError(response: Response): Promise<ApiError> {
  let body: ErrorPayload = {};
  try { body = await response.json() as ErrorPayload; } catch { /* status remains authoritative */ }
  const detail = body.error && typeof body.error === 'object' ? body.error : body;
  return new ApiError(detail.message || 'The private resume service could not complete this request.', response.status, detail.code || 'request_failed');
}
function assertRecord(value: unknown): asserts value is JsonRecord {
  if (!value || typeof value !== 'object') throw new ApiError('The service returned an invalid response.', 502, 'invalid_response');
}
function assertId(value: unknown): asserts value is JsonRecord & { id: string } {
  assertRecord(value);
  if (typeof value.id !== 'string' || !value.id) throw new ApiError('The service response is missing a resource ID.', 502, 'invalid_response');
}
function optionalString(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined; }
function strings(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []; }
function idempotencyHeaders(key: string): HeadersInit { return { 'Idempotency-Key': key }; }
function rejectTerminalStatus(value: JsonRecord): void {
  if (['deleted', 'revoked', 'quota_exhausted', 'entitlement_revoked', 'expired'].includes(String(value.status || ''))) throw new ApiError('The requested resume resource is no longer available.', 409, String(value.status));
}
function titleFromCode(code: string): string { const text = code.replace(/[_-]+/g, ' ').trim(); return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Resume diagnostic'; }
function mapUsage(value: unknown): Partial<ResumeUsage> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as JsonRecord;
  function pair(key: string, expected?: number): { used: number; limit: number } | undefined {
    const item = row[key]; if (!item || typeof item !== 'object') return undefined;
    const quota = item as JsonRecord;
    const valid = typeof quota.used === 'number' && Number.isInteger(quota.used) && quota.used >= 0
      && typeof quota.limit === 'number' && Number.isInteger(quota.limit) && quota.limit >= quota.used
      && (expected === undefined || quota.limit === expected);
    return valid ? { used: quota.used as number, limit: quota.limit as number } : undefined;
  }
  const anonymous = pair('anonymousScans', 1), scans = pair('atsScans'), roles = pair('roleSlots', 1), tailoring = pair('tailoring', 3), rescans = pair('rescans', 3), exports = pair('exports', 5);
  return {
    ...(anonymous && { anonymousScans: anonymous.used, anonymousScanLimit: 1 as const }),
    ...(scans && { atsScans: scans.used, atsScanLimit: scans.limit }),
    ...(roles && { roleSlots: roles.used, roleSlotLimit: 1 as const }),
    ...(tailoring && { tailoring: tailoring.used, tailoringLimit: 3 as const }),
    ...(rescans && { rescans: rescans.used, rescanLimit: 3 as const }),
    ...(exports && { exports: exports.used, exportLimit: 5 as const }),
  };
}
function mapScan(value: unknown): ResumeScan {
  assertId(value);
  if (typeof value.status !== 'string') throw new ApiError('The service response is missing scan status.', 502, 'invalid_response');
  rejectTerminalStatus(value);
  const diagnostic = value.diagnostic && typeof value.diagnostic === 'object' ? value.diagnostic as JsonRecord : undefined;
  const requirements = new Map<string, string>();
  if (Array.isArray(diagnostic?.requirements)) for (const item of diagnostic.requirements) {
    if (item && typeof item === 'object') { const row = item as JsonRecord; if (typeof row.id === 'string' && typeof row.term === 'string') requirements.set(row.id, row.term); }
  }
  const issues: ResumeIssue[] | undefined = Array.isArray(diagnostic?.issues) ? diagnostic.issues.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as JsonRecord; if (typeof row.message !== 'string') return [];
    const code = optionalString(row.code) || `issue-${index + 1}`;
    return [{ id: code, priority: row.severity === 'warning' ? 'high' : row.severity === 'info' ? 'low' : 'medium', title: titleFromCode(code), detail: row.message } satisfies ResumeIssue];
  }) : undefined;
  const evidence: EvidenceItem[] | undefined = Array.isArray(value.evidence) ? value.evidence.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as JsonRecord, requirementId = optionalString(row.requirementId), state = String(row.state);
    if (!requirementId || !['supported', 'missing_wording', 'missing_evidence', 'ambiguous'].includes(state) || typeof row.rationale !== 'string') return [];
    return [{ id: optionalString(row.id) || `${value.id}:${requirementId}:${index}`, label: requirements.get(requirementId) || requirementId, state: state as EvidenceState, rationale: row.rationale, resumeSpanIds: strings(row.resumeSpanIds), jdRequirementId: requirementId }];
  }) : undefined;
  const status = value.status as ResumeScanStatus;
  return { id: value.id, status, fileName: optionalString(value.fileName), jobTitle: optionalString(value.jobTitle), jobDescriptionStatus: status === 'jd_mapped_result' ? 'AVAILABLE' : status === 'no_jd_result' ? 'NOT_AVAILABLE_NO_JD' : undefined, diagnosticScore: typeof diagnostic?.score === 'number' ? diagnostic.score : undefined, issues, evidence, usage: mapUsage(value.usage), message: optionalString(value.message), updatedAt: optionalString(value.updatedAt) };
}
function mapTailoring(value: unknown): TailoringSet {
  assertId(value);
  if (typeof value.scanId !== 'string' || !Array.isArray(value.suggestions) || !['not_started', 'ready', 'quota_exhausted', 'entitlement_revoked'].includes(String(value.status))) throw new ApiError('The service response is missing traceable suggestions.', 502, 'invalid_response');
  const suggestions = value.suggestions.map((item, index): TailoringSuggestion => {
    if (!item || typeof item !== 'object') throw new ApiError('The service returned an invalid suggestion.', 502, 'invalid_response');
    const row = item as JsonRecord;
    if (typeof row.id !== 'string' || typeof row.sourceText !== 'string' || typeof row.proposedText !== 'string' || typeof row.rationale !== 'string' || !['proposed', 'accepted', 'rejected'].includes(String(row.decision))) throw new ApiError('The service returned an invalid suggestion.', 502, 'invalid_response');
    const source = row.sourceText.trim();
    return { id: row.id, title: `Source: ${source.slice(0, 72) || `resume passage ${index + 1}`}`, sourceText: row.sourceText, proposedText: row.proposedText, rationale: row.rationale, resumeSpanIds: strings(row.sourceSpanIds), jdRequirementIds: strings(row.requirementIds), jdRequirementLabels: strings(row.requirementLabels), decision: row.decision as TailoringSuggestion['decision'] };
  });
  const generationRow = value.generation && typeof value.generation === 'object' ? value.generation as JsonRecord : undefined;
  const generation = generationRow?.provider === 'DeepSeek' && typeof generationRow.model === 'string' && typeof generationRow.validated === 'boolean'
    ? { provider: 'DeepSeek' as const, model: generationRow.model, validated: generationRow.validated }
    : undefined;
  const inputsRow = value.inputs && typeof value.inputs === 'object' ? value.inputs as JsonRecord : undefined;
  const inputs = inputsRow && ['ready', 'missing'].includes(String(inputsRow.resume)) && ['ready', 'missing'].includes(String(inputsRow.jobDescription))
    ? { resume: inputsRow.resume as 'ready' | 'missing', jobDescription: inputsRow.jobDescription as 'ready' | 'missing' }
    : undefined;
  const contextRow = value.context && typeof value.context === 'object' ? value.context as JsonRecord : undefined;
  const matchedRequirements = Array.isArray(value.matchedRequirements) ? value.matchedRequirements.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as JsonRecord;
    return typeof row.id === 'string' && typeof row.label === 'string' && typeof row.rationale === 'string' ? [{ id: row.id, label: row.label, rationale: row.rationale }] : [];
  }) : undefined;
  const evidenceGaps = Array.isArray(value.evidenceGaps) ? value.evidenceGaps.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as JsonRecord;
    const state = String(row.state);
    if (typeof row.id !== 'string' || typeof row.label !== 'string' || typeof row.rationale !== 'string' || !['missing_evidence', 'ambiguous'].includes(state)) return [];
    return [{ id: row.id, label: row.label, state: state as 'missing_evidence' | 'ambiguous', rationale: row.rationale }];
  }) : undefined;
  const outcome = value.outcome === 'needs_more_detail' || value.outcome === 'already_matched' ? value.outcome : undefined;
  return { id: value.id, scanId: value.scanId, status: value.status as TailoringSet['status'], targetChanged: typeof value.targetChanged === 'boolean' ? value.targetChanged : undefined, outcome, suggestions, matchedRequirements, evidenceGaps, versionId: optionalString(value.versionId), generation, inputs, context: contextRow ? { fileName: optionalString(contextRow.fileName) } : undefined, usage: mapUsage(value.usage) };
}

function mapResumeHealth(value: unknown): ResumeHealth {
  assertId(value);
  if (typeof value.scanId !== 'string' || !['analyzing', 'ready', 'partial'].includes(String(value.status))
    || !['not_requested', 'pending', 'ready', 'unavailable', 'invalid'].includes(String(value.aiStatus))
    || typeof value.rulesVersion !== 'string' || typeof value.hasJobDescription !== 'boolean'
    || !value.targetContext || typeof value.targetContext !== 'object'
    || !value.summary || typeof value.summary !== 'object' || !value.snapshot || typeof value.snapshot !== 'object' || !Array.isArray(value.findings)) {
    throw new ApiError('The service returned an invalid Resume Health result.', 502, 'invalid_response');
  }
  const target = value.targetContext as JsonRecord;
  const summary = value.summary as JsonRecord;
  const snapshot = value.snapshot as JsonRecord;
  const metrics = snapshot.metrics && typeof snapshot.metrics === 'object' ? snapshot.metrics as JsonRecord : undefined;
  const strictStrings = (input: unknown): string[] => {
    if (!Array.isArray(input) || input.some((item) => typeof item !== 'string')) throw new ApiError('The service returned an invalid resume snapshot.', 502, 'invalid_response');
    return input;
  };
  if (!['AVAILABLE', 'NOT_AVAILABLE_NO_JD'].includes(String(target.status)) || typeof target.message !== 'string'
    || !['total', 'high', 'medium', 'low'].every((key) => typeof summary[key] === 'number' && Number.isInteger(summary[key]) && Number(summary[key]) >= 0)) {
    throw new ApiError('The service returned an invalid Resume Health summary.', 502, 'invalid_response');
  }
  if (!Array.isArray(snapshot.sections) || !Array.isArray(snapshot.highlights) || !Array.isArray(snapshot.strengths) || !metrics
    || !['wordCount', 'bulletCount', 'quantifiedStatementCount', 'datedEntryCount'].every((key) => typeof metrics[key] === 'number' && Number.isInteger(metrics[key]) && Number(metrics[key]) >= 0)) {
    throw new ApiError('The service returned an invalid resume snapshot.', 502, 'invalid_response');
  }
  const strengths = snapshot.strengths.map((item): ResumeHealthStrength => {
    if (!item || typeof item !== 'object') throw new ApiError('The service returned an invalid resume strength.', 502, 'invalid_response');
    const row = item as JsonRecord;
    if (typeof row.code !== 'string' || typeof row.title !== 'string' || typeof row.detail !== 'string') throw new ApiError('The service returned an invalid resume strength.', 502, 'invalid_response');
    return { code: row.code, title: row.title, detail: row.detail, evidence: strictStrings(row.evidence) };
  });
  const findings = value.findings.map((item): ResumeHealthFinding => {
    if (!item || typeof item !== 'object') throw new ApiError('The service returned an invalid Resume Health finding.', 502, 'invalid_response');
    const row = item as JsonRecord;
    if (typeof row.id !== 'string' || !['consistency', 'clarity', 'chronology', 'duplication', 'target_context'].includes(String(row.category))
      || !['high', 'medium', 'low'].includes(String(row.severity)) || typeof row.code !== 'string'
      || typeof row.title !== 'string' || typeof row.detail !== 'string' || !['deterministic', 'ai'].includes(String(row.source))) {
      throw new ApiError('The service returned an invalid Resume Health finding.', 502, 'invalid_response');
    }
    return { id: row.id, category: row.category as ResumeHealthFinding['category'], severity: row.severity as ResumeHealthFinding['severity'], code: row.code, title: row.title, detail: row.detail, evidence: strings(row.evidence), source: row.source as ResumeHealthFinding['source'] };
  });
  return {
    id: value.id, scanId: value.scanId, status: value.status as ResumeHealth['status'], aiStatus: value.aiStatus as ResumeHealth['aiStatus'],
    rulesVersion: value.rulesVersion, hasJobDescription: value.hasJobDescription,
    targetContext: { status: target.status as ResumeHealth['targetContext']['status'], message: target.message },
    summary: { total: summary.total as number, high: summary.high as number, medium: summary.medium as number, low: summary.low as number },
    snapshot: {
      sections: strictStrings(snapshot.sections), highlights: strictStrings(snapshot.highlights), strengths,
      metrics: { wordCount: metrics.wordCount as number, bulletCount: metrics.bulletCount as number, quantifiedStatementCount: metrics.quantifiedStatementCount as number, datedEntryCount: metrics.datedEntryCount as number },
    },
    findings, updatedAt: optionalString(value.updatedAt),
  };
}

function mapVersion(value: unknown, requireContent = false): ResumeVersion {
  assertId(value);
  if (typeof value.scanId !== 'string' || !['version_ready', 'rescanned', 'exported', 'entitlement_revoked'].includes(String(value.status))) throw new ApiError('The service returned an invalid resume version.', 502, 'invalid_response');
  const sourceText = optionalString(value.sourceText), acceptedText = optionalString(value.acceptedText);
  if (requireContent && (sourceText === undefined || acceptedText === undefined)) throw new ApiError('The service response is missing version content.', 502, 'invalid_response');
  return { id: value.id, scanId: value.scanId, status: value.status as ResumeVersion['status'], sourceText, acceptedText, acceptedCount: typeof value.acceptedCount === 'number' ? value.acceptedCount : undefined, usage: mapUsage(value.usage) };
}

export function createResumeApiClient(baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || '', fetcher: Fetch = fetch) {
  async function request(path: string, init: RequestInit = {}): Promise<unknown> {
    let base: string;
    try { base = resolveConfiguredBase(baseUrl); } catch { throw new ApiError('The private resume service is not configured.', 0, 'network_error'); }
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 20_000);
    const isForm = init.body instanceof FormData;
    try {
      const response = await fetcher(`${base}${path}`, { ...init, credentials: 'include', signal: controller.signal, headers: { Accept: 'application/json', ...(!isForm && init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
      if (!response.ok) throw await parseError(response);
      if (response.status === 204) return null;
      try { return await response.json(); } catch { throw new ApiError('The service returned an invalid response.', 502, 'invalid_response'); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const timedOut = error instanceof DOMException && error.name === 'AbortError';
      throw new ApiError(timedOut ? 'The private resume service timed out.' : 'The private resume service is unreachable.', 0, timedOut ? 'timeout' : 'network_error');
    } finally { clearTimeout(timeout); }
  }
  return {
    async createScan(file: File, jobDescription: string, idempotencyKey: string): Promise<ResumeScan> {
      const validation = validateResumeFile(file); if (validation) throw new ApiError(validation, 400, 'invalid_file');
      const upload = new FormData(); upload.append('resume', file);
      const uploadValue = await request('/v1/resume/uploads', { method: 'POST', body: upload, headers: idempotencyHeaders(`${idempotencyKey}:upload`) });
      assertId(uploadValue); if (typeof uploadValue.checksum !== 'string') throw new ApiError('The service response is missing an upload checksum.', 502, 'invalid_response');
      const completeValue = await request(`/v1/resume/uploads/${encodeURIComponent(uploadValue.id)}/complete`, { method: 'POST', body: JSON.stringify({ checksum: uploadValue.checksum }), headers: idempotencyHeaders(`${idempotencyKey}:complete`) });
      assertId(completeValue); if (completeValue.status !== 'ready') throw new ApiError('The private document parser is unavailable; no scan was created.', 503, String(completeValue.code || 'parse_failed'));
      return mapScan(await request('/v1/resume/scans', { method: 'POST', body: JSON.stringify({ documentId: uploadValue.id, ...(jobDescription.trim() ? { jobDescription: jobDescription.trim() } : {}) }), headers: idempotencyHeaders(idempotencyKey) }));
    },
    async getScan(id: string): Promise<ResumeScan> { return mapScan(await request(`/v1/resume/scans/${encodeURIComponent(id)}`)); },
    async getResumeHealth(id: string): Promise<ResumeHealth> { return mapResumeHealth(await request(`/v1/resume/scans/${encodeURIComponent(id)}/health`)); },
    async createResumeHealth(id: string): Promise<ResumeHealth> { return mapResumeHealth(await request(`/v1/resume/scans/${encodeURIComponent(id)}/health`, { method: 'POST', body: JSON.stringify({ ai: false }) })); },
    async enhanceResumeHealth(id: string): Promise<ResumeHealth> { return mapResumeHealth(await request(`/v1/resume/scans/${encodeURIComponent(id)}/health`, { method: 'POST', body: JSON.stringify({ ai: true }) })); },
    async deleteScan(id: string, idempotencyKey: string): Promise<ResumeDeletion> {
      const value = await request(`/v1/resume/scans/${encodeURIComponent(id)}?confirm=true`, { method: 'DELETE', headers: idempotencyHeaders(idempotencyKey) }); assertId(value);
      if (typeof value.scanId !== 'string' || !['queued', 'completed'].includes(String(value.status))) throw new ApiError('The service returned an invalid deletion job.', 502, 'invalid_response');
      return { id: value.id, scanId: value.scanId, status: value.status as ResumeDeletion['status'] };
    },
    async addJobDescription(scanId: string, jobDescription: string, idempotencyKey: string): Promise<TailoringSet> {
      return mapTailoring(await request(`/v1/resume/scans/${encodeURIComponent(scanId)}`, { method: 'PATCH', body: JSON.stringify({ jobDescription: jobDescription.trim() }), headers: idempotencyHeaders(idempotencyKey) }));
    },
    async startTailoring(scanId: string, idempotencyKey: string): Promise<TailoringSet> { return mapTailoring(await request(`/v1/resume/scans/${encodeURIComponent(scanId)}/tailor`, { method: 'POST', body: '{}', headers: idempotencyHeaders(idempotencyKey) })); },
    async getTailoring(scanId: string): Promise<TailoringSet> { return mapTailoring(await request(`/v1/resume/scans/${encodeURIComponent(scanId)}/tailor`)); },
    async decideSuggestion(id: string, decision: 'accept' | 'reject', idempotencyKey: string): Promise<SuggestionDecision> {
      const value = await request(`/v1/resume/suggestions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ decision }), headers: idempotencyHeaders(idempotencyKey) }); assertId(value);
      if (!['accepted', 'rejected'].includes(String(value.decision)) || typeof value.versionId !== 'string' || typeof value.acceptedCount !== 'number') throw new ApiError('The service returned an invalid suggestion decision.', 502, 'invalid_response');
      return { id: value.id, decision: value.decision as SuggestionDecision['decision'], versionId: value.versionId, acceptedCount: value.acceptedCount };
    },
    async getVersion(id: string): Promise<ResumeVersion> { return mapVersion(await request(`/v1/resume/versions/${encodeURIComponent(id)}`), true); },
    async rescanVersion(id: string, idempotencyKey: string): Promise<ResumeVersion> { return mapVersion(await request(`/v1/resume/versions/${encodeURIComponent(id)}/rescan`, { method: 'POST', body: '{}', headers: idempotencyHeaders(idempotencyKey) })); },
    async createExport(id: string, template: TemplateKey, format: ExportFormat, idempotencyKey: string): Promise<ResumeExport> {
      const value = await request(`/v1/resume/versions/${encodeURIComponent(id)}/exports`, { method: 'POST', body: JSON.stringify({ template, format }), headers: idempotencyHeaders(idempotencyKey) }); assertId(value);
      if (value.status === 'ready') {
        const expiry = typeof value.expiresAt === 'string' ? Date.parse(value.expiresAt) : Number.NaN, expectedOrigin = new URL(resolveConfiguredBase(baseUrl)).origin;
        let normalized: URL | undefined; try { normalized = new URL(String(value.downloadUrl), `${expectedOrigin}/`); } catch { /* rejected below */ }
        if (typeof value.downloadUrl !== 'string' || !normalized || normalized.protocol !== 'https:' || normalized.origin !== expectedOrigin || !Number.isFinite(expiry) || expiry <= Date.now()) throw new ApiError('The export handle is invalid or expired.', 502, 'invalid_response');
        return { id: value.id, status: 'ready', url: normalized.href, expiresAt: value.expiresAt as string };
      }
      if (!['queued', 'failed', 'expired', 'revoked'].includes(String(value.status))) throw new ApiError('The service returned an invalid export.', 502, 'invalid_response');
      return { id: value.id, status: value.status as ResumeExport['status'], message: optionalString(value.message), expiresAt: optionalString(value.expiresAt) };
    },
    async getExportStatus(id: string, template: TemplateKey, format: ExportFormat, idempotencyKey: string): Promise<ResumeExportStatus> {
      const value = await request(`/v1/resume/versions/${encodeURIComponent(id)}/exports?template=${encodeURIComponent(template)}&format=${format}`, { method: 'GET', headers: idempotencyHeaders(idempotencyKey) });
      assertRecord(value);
      const state = String(value.state);
      if (typeof value.requestId !== 'string' || !['processing', 'ready', 'retryable', 'needs_support'].includes(state)
        || typeof value.fileGenerated !== 'boolean' || typeof value.quotaDeducted !== 'boolean' || typeof value.retryAllowed !== 'boolean') {
        throw new ApiError('The export recovery response is invalid.', 502, 'invalid_response');
      }
      let result: ResumeExport | undefined;
      if (value.result !== undefined) {
        const row = value.result;
        assertId(row);
        const expiry = typeof row.expiresAt === 'string' ? Date.parse(row.expiresAt) : Number.NaN;
        const expectedOrigin = new URL(resolveConfiguredBase(baseUrl)).origin;
        let normalized: URL | undefined; try { normalized = new URL(String(row.downloadUrl), `${expectedOrigin}/`); } catch { /* rejected below */ }
        if (row.status !== 'ready' || typeof row.downloadUrl !== 'string' || !normalized || normalized.protocol !== 'https:' || normalized.origin !== expectedOrigin || !Number.isFinite(expiry) || expiry <= Date.now()) throw new ApiError('The recovered export handle is invalid or expired.', 502, 'invalid_response');
        result = { id: row.id, status: 'ready', url: normalized.href, expiresAt: row.expiresAt as string };
      }
      return {
        requestId: value.requestId,
        state: state as ResumeExportStatus['state'],
        fileGenerated: value.fileGenerated,
        quotaDeducted: value.quotaDeducted,
        retryAllowed: value.retryAllowed,
        errorCode: optionalString(value.errorCode),
        message: optionalString(value.message),
        retryAfterSeconds: typeof value.retryAfterSeconds === 'number' ? value.retryAfterSeconds : undefined,
        result,
      };
    },
  };
}

export const resumeApi = createResumeApiClient();
