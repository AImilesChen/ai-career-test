import { buildDeepSeekChatRequest, resolveReportProviderConfig, type ReportProviderEnvironment } from './report-provider';

export type ResumeTailoringSourceSpan = { id: string; text: string };
export type ResumeTailoringInput = {
  sourceSpans: ResumeTailoringSourceSpan[];
  requirements: string[];
};
export type ResumeTailoringSuggestion = {
  sourceSpanId: string;
  sourceText: string;
  proposedText: string;
  rationale: string;
  requirementTerms: string[];
};

type ProviderSuggestion = {
  sourceSpanId?: unknown;
  proposedText?: unknown;
  rationale?: unknown;
  requirementTerms?: unknown;
};

type RejectionReason = 'invalid_shape' | 'unsafe_markup' | 'unsupported_number' | 'unchanged' | 'unsupported_escalation' | 'unsupported_protected_claim' | 'unsupported_token' | 'unsupported_requirement';
type RejectedCandidate = { sourceSpanId: string; reason: RejectionReason; unsupportedTokens?: string[] };
type ValidationResult = { accepted: ResumeTailoringSuggestion[]; rejectionReasons: Partial<Record<RejectionReason, number>>; rejectedCandidates: RejectedCandidate[] };

const SECTION_HEADINGS = new Set(['experience', 'work experience', 'employment', 'education', 'skills', 'summary', 'profile', 'projects', 'certifications']);
const REQUIREMENT_STOP_WORDS = new Set(['about', 'after', 'also', 'and', 'are', 'for', 'from', 'have', 'into', 'need', 'our', 'that', 'the', 'this', 'with', 'years', 'you', 'your']);
const ESCALATION_CLAIMS = ['led', 'lead', 'mentored', 'mentoring', 'managed', 'owned', 'oversaw', 'increased', 'grew', 'generated', 'saved', 'launched', 'directed', 'supervised', 'spearheaded', 'founded'];
const PROTECTED_CLAIM_TOKENS = new Set(['coach', 'coached', 'coaching', 'head', 'headed', 'lead', 'leader', 'leadership', 'manage', 'managed', 'manager', 'managing', 'mentor', 'mentored', 'mentoring', 'oversee', 'oversaw', 'supervise', 'supervised', 'team', 'teams', 'reports']);
const SAFE_REWRITE_TOKENS = new Set(['a', 'an', 'as', 'at', 'by', 'in', 'of', 'on', 'or', 'to', 'via', 'achieved', 'and', 'built', 'created', 'delivered', 'developed', 'drove', 'driving', 'enabled', 'enabling', 'enhanced', 'ensured', 'ensuring', 'for', 'from', 'improved', 'implemented', 'into', 'maintained', 'optimized', 'reduced', 'reducing', 'streamlined', 'strengthened', 'supported', 'that', 'the', 'through', 'using', 'while', 'with', 'across']);
const SUPPORTED_PARAPHRASE_FAMILIES = [
  {
    supports: (sourceTokens: Set<string>) => ['collaborated', 'collaboration', 'partnered', 'coordinated'].some((signal) => sourceTokens.has(signal))
      || (sourceTokens.has('worked') && sourceTokens.has('with') && ['team', 'teams', 'stakeholder', 'stakeholders'].some((signal) => sourceTokens.has(signal))),
    allowed: new Set(['collaborated', 'collaboration', 'collaborative', 'partnered', 'coordinated', 'cross', 'functional', 'functionally']),
  },
];

function tokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z][a-z0-9+#]*/g) || [];
}

function tokenStem(token: string): string {
  if (token.length > 5 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3).replace(/(.)\1$/, '$1');
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2).replace(/(.)\1$/, '$1');
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s')) return token.slice(0, -1);
  return token;
}

function isFactPreservingToken(token: string, sourceTokens: Set<string>): boolean {
  if (sourceTokens.has(token) || SAFE_REWRITE_TOKENS.has(token)) return true;
  const stem = tokenStem(token);
  if ([...sourceTokens].some((sourceToken) => tokenStem(sourceToken) === stem)) return true;
  return SUPPORTED_PARAPHRASE_FAMILIES.some((family) => family.supports(sourceTokens) && family.allowed.has(token));
}

function isSectionHeading(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (SECTION_HEADINGS.has(normalized)) return true;
  return normalized.split(' ').length <= 4 && /\b(experience|employment|education|skills|projects|certifications|summary|profile)\b/.test(normalized);
}

function looksLikeContact(text: string): boolean {
  return /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text)
    || /(?:https?:\/\/|www\.|linkedin\.com|github\.com)/i.test(text)
    || /(?:\+?\d[\d\s().-]{7,}\d)/.test(text)
    || /\b\d{1,6}\s+[A-Za-z0-9.' -]+\s(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|court|ct)\b/i.test(text)
    || /\b\d{5}(?:-\d{4})?\b/.test(text)
    || /^[A-Za-z .'-]+,\s*[A-Z]{2}(?:\s+\d{5})?$/.test(text);
}

function requirementTerms(jobDescription: string): string[] {
  const counts = new Map<string, number>();
  for (const token of tokens(jobDescription)) {
    if (REQUIREMENT_STOP_WORDS.has(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 24)
    .map(([term]) => term);
}

export function buildResumeTailoringInput(resumeText: string, jobDescription: string): ResumeTailoringInput {
  const nonEmptySpans = resumeText
    .split(/\r?\n/)
    .map((raw, index) => ({ id: `span-${index + 1}`, text: raw.trim() }))
    .filter(({ text }) => Boolean(text));
  const firstNonEmptyId = nonEmptySpans[0]?.id;
  const firstSectionIndex = nonEmptySpans.findIndex(({ text }) => isSectionHeading(text));
  const sourceSpans = nonEmptySpans
    .filter(({ id, text }, index) => (firstSectionIndex < 0 || index > firstSectionIndex)
      && !looksLikeContact(text)
      && !isSectionHeading(text)
      && !(id === firstNonEmptyId && text.split(/\s+/).length <= 5))
    .slice(0, 40)
    .map((span) => ({ ...span, text: span.text.slice(0, 700) }));
  return { sourceSpans, requirements: requirementTerms(jobDescription) };
}

function numbers(text: string): string[] {
  return text.match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
}

function containsUnsafeMarkup(text: string): boolean {
  return /<\/?[a-z][^>]*>|\[[^\]]+\]\([^)]*\)|https?:\/\//i.test(text);
}

function materialComparison(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^[\s•◦▪●*\-–—]+/u, '')
    .replace(/[^\p{L}\p{N}%+]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function explicitlySaysNoChange(rationale: string): boolean {
  return /\b(?:no (?:changes?|rewrite|improvement)s? (?:are )?(?:needed|required)|keep(?:ing)? (?:the )?original|already (?:clear|aligned|strong))\b/i.test(rationale);
}

function validateResumeTailoringSuggestionsWithDiagnostics(input: ResumeTailoringInput, raw: ProviderSuggestion[]): ValidationResult {
  const spanById = new Map(input.sourceSpans.map((span) => [span.id, span]));
  const allowedRequirements = new Set(input.requirements);
  const seen = new Set<string>();
  const accepted: ResumeTailoringSuggestion[] = [];
  const rejectionReasons: Partial<Record<RejectionReason, number>> = {};
  const rejectedCandidates: RejectedCandidate[] = [];
  const reject = (reason: RejectionReason, sourceSpanId: string, unsupportedTokens?: string[]) => {
    rejectionReasons[reason] = (rejectionReasons[reason] || 0) + 1;
    if (rejectedCandidates.length < 4) rejectedCandidates.push({ sourceSpanId, reason, ...(unsupportedTokens?.length ? { unsupportedTokens: unsupportedTokens.slice(0, 8) } : {}) });
  };

  for (const candidate of raw.slice(0, 8)) {
    const sourceSpanId = typeof candidate.sourceSpanId === 'string' ? candidate.sourceSpanId : '';
    const source = spanById.get(sourceSpanId);
    const proposedText = typeof candidate.proposedText === 'string' ? candidate.proposedText.trim() : '';
    const rationale = typeof candidate.rationale === 'string' ? candidate.rationale.trim() : '';
    if (!source || seen.has(sourceSpanId) || !proposedText || proposedText.length > 700 || !rationale || rationale.length > 360) { reject('invalid_shape', sourceSpanId); continue; }
    if (containsUnsafeMarkup(proposedText) || containsUnsafeMarkup(rationale)) { reject('unsafe_markup', sourceSpanId); continue; }

    const sourceNumbers = new Set(numbers(source.text));
    if (numbers(proposedText).some((number) => !sourceNumbers.has(number))) { reject('unsupported_number', sourceSpanId); continue; }
    const sourceLower = source.text.toLowerCase();
    const proposedLower = proposedText.toLowerCase();
    if (materialComparison(proposedText) === materialComparison(source.text) || explicitlySaysNoChange(rationale)) { reject('unchanged', sourceSpanId); continue; }
    if (ESCALATION_CLAIMS.some((claim) => proposedLower.includes(claim) && !sourceLower.includes(claim))) { reject('unsupported_escalation', sourceSpanId); continue; }
    const sourceTokens = new Set(tokens(sourceLower));
    const proposedTokens = new Set(tokens(proposedLower));
    if ([...PROTECTED_CLAIM_TOKENS].some((term) => proposedTokens.has(term) && !sourceTokens.has(term))) { reject('unsupported_protected_claim', sourceSpanId); continue; }
    const unsupportedTokens = [...proposedTokens].filter((term) => !isFactPreservingToken(term, sourceTokens));
    if (unsupportedTokens.length) { reject('unsupported_token', sourceSpanId, unsupportedTokens); continue; }
    const unsupportedRequirements = input.requirements.filter((term) => proposedTokens.has(term) && !isFactPreservingToken(term, sourceTokens));
    if (unsupportedRequirements.length) { reject('unsupported_requirement', sourceSpanId, unsupportedRequirements); continue; }

    const requirementTerms = Array.isArray(candidate.requirementTerms)
      ? candidate.requirementTerms.filter((term): term is string => typeof term === 'string' && allowedRequirements.has(term.toLowerCase())).map((term) => term.toLowerCase()).slice(0, 6)
      : [];
    seen.add(sourceSpanId);
    accepted.push({ sourceSpanId, sourceText: source.text, proposedText, rationale, requirementTerms });
  }
  return { accepted, rejectionReasons, rejectedCandidates };
}

export function validateResumeTailoringSuggestions(input: ResumeTailoringInput, raw: ProviderSuggestion[]): ResumeTailoringSuggestion[] {
  return validateResumeTailoringSuggestionsWithDiagnostics(input, raw).accepted;
}

function parseProviderContent(content: unknown): ProviderSuggestion[] {
  if (typeof content !== 'string' || !content.trim()) return [];
  const normalized = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed = JSON.parse(normalized) as { suggestions?: unknown };
  return Array.isArray(parsed.suggestions) ? parsed.suggestions as ProviderSuggestion[] : [];
}

export async function generateResumeTailoringSuggestions(
  resumeText: string,
  jobDescription: string,
  environment: ReportProviderEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<ResumeTailoringSuggestion[]> {
  const input = buildResumeTailoringInput(resumeText, jobDescription);
  if (!input.sourceSpans.length || !input.requirements.length) {
    console.info('resume_tailoring_generation', {
      outcome: 'no_safe_suggestions',
      category: !input.sourceSpans.length ? 'resume_evidence_insufficient' : 'jd_evidence_mismatch',
      attempts: 0,
      providerSuggestionCount: 0,
      acceptedSuggestionCount: 0,
      rejectionReasons: {},
    });
    return [];
  }
  const { apiKey, apiBase, model } = resolveReportProviderConfig(environment);
  const basePrompt = [
    'Return strict JSON with this shape: {"suggestions":[{"sourceSpanId":"span-1","proposedText":"...","rationale":"...","requirementTerms":["..."]}]}.',
    'Improve only the supplied resume spans for clarity, ATS readability, and relevance to the supplied requirement terms.',
    'Every suggestion must cite exactly one sourceSpanId. Preserve the source meaning. Never invent metrics, employers, titles, leadership, scope, skills, dates, credentials, or achievements.',
    `To pass validation, preserve every factual claim. You may use grammatical variants, ATS-friendly phrasing supported by the cited source, or these neutral rewrite tokens: ${[...SAFE_REWRITE_TOKENS].join(', ')}. A job-description term is allowed only when the source span already supports the same fact.`,
    'Do not output markdown or HTML. Formatting-only edits (bullets, whitespace, punctuation, or capitalization) are not material suggestions. Never return a suggestion whose rationale says no change is needed. Return at most 8 material suggestions; return an empty array when no safe improvement exists.',
    JSON.stringify(input),
  ].join('\n');
  const aggregateReasons: Partial<Record<RejectionReason, number>> = {};
  let providerSuggestionCount = 0;
  let previousFeedback: RejectedCandidate[] = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const retryInstruction = attempt === 2
      ? `\nThis is the single validation retry. Use this candidate-specific validation feedback: ${JSON.stringify(previousFeedback)}. Correct only the listed failures. Return at most 4 minimal rewrites, preserve every source fact, and omit any candidate that cannot be corrected without inventing information.`
      : '';
    const body = { ...buildDeepSeekChatRequest(model, `${basePrompt}${retryInstruction}`), max_tokens: 2400, temperature: 0.2, response_format: { type: 'json_object' as const } };
    let response: Response;
    try {
      response = await fetcher(`${apiBase}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Error('resume_ai_provider_unavailable');
    }
    if (!response.ok) throw new Error('resume_ai_provider_unavailable');
    try {
      const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
      const raw = parseProviderContent(payload.choices?.[0]?.message?.content);
      providerSuggestionCount += raw.length;
      const result = validateResumeTailoringSuggestionsWithDiagnostics(input, raw);
      for (const [reason, count] of Object.entries(result.rejectionReasons)) {
        aggregateReasons[reason as RejectionReason] = (aggregateReasons[reason as RejectionReason] || 0) + Number(count);
      }
      if (result.accepted.length) return result.accepted;
      previousFeedback = result.rejectedCandidates;
    } catch {
      throw new Error('resume_ai_invalid_response');
    }
  }
  const sourceTokenSet = new Set(input.sourceSpans.flatMap((span) => tokens(span.text)));
  const requirementTokenSet = new Set(input.requirements.flatMap((requirement) => tokens(requirement)));
  const jdEvidenceMismatch = requirementTokenSet.size > 0 && ![...requirementTokenSet].some((token) => sourceTokenSet.has(token));
  console.info('resume_tailoring_generation', {
    outcome: 'no_safe_suggestions',
    category: providerSuggestionCount === 0 ? 'provider_empty' : jdEvidenceMismatch ? 'jd_evidence_mismatch' : 'validation_rejected',
    attempts: 2,
    providerSuggestionCount,
    acceptedSuggestionCount: 0,
    rejectionReasons: aggregateReasons,
    rejectedCandidates: previousFeedback,
  });
  return [];
}
