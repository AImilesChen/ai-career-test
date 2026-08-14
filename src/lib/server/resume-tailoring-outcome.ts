export type TailoringOutcome = 'needs_more_detail' | 'already_matched';
export const TAILORING_POLICY_VERSION = 'deepseek-v4-pro-grounded-v3';

export const RECORD_TAILORING_OUTCOME_SQL = `
UPDATE analyses
SET diagnostic_json = json_set(
  CASE WHEN json_valid(diagnostic_json) THEN diagnostic_json ELSE '{}' END,
  '$.tailoringOutcome', ?,
  '$.tailoringJdHash', ?,
  '$.tailoringPolicyVersion', ?
), updated_at = ?
WHERE id = ?
  AND status <> 'deleted'
  AND EXISTS (
    SELECT 1 FROM job_descriptions
    WHERE scan_id = ? AND normalized_hash = ?
  )
  AND NOT EXISTS (SELECT 1 FROM suggestions WHERE analysis_id = ?)
  AND NOT EXISTS (
    SELECT 1 FROM versions
    WHERE analysis_id = ? AND status <> 'deleted'
  )
`;

export function tailoringOutcomeFor(diagnosticJson: unknown, normalizedHash: unknown): TailoringOutcome | undefined {
  try {
    const diagnostic = JSON.parse(String(diagnosticJson || '{}')) as { tailoringOutcome?: unknown; tailoringJdHash?: unknown; tailoringPolicyVersion?: unknown };
    if (diagnostic.tailoringJdHash !== normalizedHash || diagnostic.tailoringPolicyVersion !== TAILORING_POLICY_VERSION) return undefined;
    return diagnostic.tailoringOutcome === 'needs_more_detail' || diagnostic.tailoringOutcome === 'already_matched' ? diagnostic.tailoringOutcome : undefined;
  } catch {
    return undefined;
  }
}

export function tailoringStatusFor(hasReadyResult: boolean, outcome: TailoringOutcome | undefined, tailoringUsed: number): 'ready' | 'not_started' | 'quota_exhausted' {
  if (hasReadyResult) return 'ready';
  if (outcome) return 'not_started';
  return tailoringUsed >= 3 ? 'quota_exhausted' : 'not_started';
}

export function noRewriteOutcomeFor(unsupportedRequirementCount: number): TailoringOutcome {
  return unsupportedRequirementCount > 0 ? 'needs_more_detail' : 'already_matched';
}
