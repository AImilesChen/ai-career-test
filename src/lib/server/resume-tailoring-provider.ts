import { buildDeepSeekChatRequest, resolveReportProviderConfig, type ReportProviderEnvironment } from './report-provider';

export type ResumeTailoringSourceSpan = { id: string; text: string; requirementTerms?: string[] };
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
export type ResumeTailoringGenerationDiagnostics = {
  category: 'validated' | 'provider_empty' | 'validation_rejected' | 'jd_evidence_mismatch' | 'resume_evidence_insufficient';
  attempts: number;
  providerCandidateCount: number;
  acceptedCandidateCount: number;
  rejectionReasons: Partial<Record<RejectionReason, number>>;
  fallbackUsed: boolean;
  strategyVersion: 'evidence-map-grounded-v5';
};
export type ResumeTailoringGenerationResult = { suggestions: ResumeTailoringSuggestion[]; diagnostics: ResumeTailoringGenerationDiagnostics };
export type ResumeEvidenceRequirement = { id: string; term: string };
export type ResumeEvidenceMapping = { requirementId: string; spanIds: string[]; state: string };
type RejectedCandidate = { sourceSpanId: string; reason: RejectionReason; unsupportedTokens?: string[] };
type ValidationResult = { accepted: ResumeTailoringSuggestion[]; rejectionReasons: Partial<Record<RejectionReason, number>>; rejectedCandidates: RejectedCandidate[] };

const SECTION_HEADINGS = new Set(['experience', 'work experience', 'employment', 'education', 'skills', 'summary', 'profile', 'projects', 'certifications']);
const REQUIREMENT_STOP_WORDS = new Set(['about', 'after', 'also', 'and', 'are', 'for', 'from', 'have', 'into', 'need', 'our', 'that', 'the', 'this', 'with', 'years', 'you', 'your']);
const ESCALATION_CLAIMS = ['led', 'lead', 'mentored', 'mentoring', 'managed', 'owned', 'oversaw', 'increased', 'grew', 'generated', 'saved', 'launched', 'directed', 'supervised', 'spearheaded', 'founded', 'revolutionized'];
const PROTECTED_CLAIM_TOKENS = new Set(['coach', 'coached', 'coaching', 'head', 'headed', 'lead', 'leader', 'leadership', 'manage', 'managed', 'manager', 'managing', 'mentor', 'mentored', 'mentoring', 'oversee', 'oversaw', 'supervise', 'supervised', 'team', 'teams', 'reports']);
const UNSUPPORTED_FACT_PATTERNS = [/\baward[- ]winning\b/i, /\bglobally distributed\b/i, /\benterprise clients?\b/i, /\b(?:bachelor(?:'s)?|master(?:'s)?|mba|phd|certified|certification|licensed|license)\b/i];
const EQUIVALENT_ACTION_VERB_SUBSTITUTIONS = new Set(['built>developed', 'developed>built', 'created>developed', 'developed>created']);
const DEVELOPMENT_ACTION_TOKENS = new Set(['build', 'built', 'create', 'created', 'creating', 'develop', 'developed', 'developing']);
const COLLABORATION_ACTION_TOKENS = new Set(['collaborate', 'collaborated', 'collaborating', 'coordinate', 'coordinated', 'coordinating', 'partner', 'partnered', 'partnering', 'work', 'worked', 'working']);
type ParaphraseFamily = {
  supports: (sourceTokens: Set<string>) => boolean;
  allowed: Set<string>;
  replaceable: Set<string>;
};
const SUPPORTED_PARAPHRASE_FAMILIES: ParaphraseFamily[] = [
  {
    supports: (sourceTokens) => ['collaborated', 'collaboration', 'partnered', 'coordinated'].some((signal) => sourceTokens.has(signal))
      || (sourceTokens.has('worked') && sourceTokens.has('with') && ['team', 'teams', 'stakeholder', 'stakeholders'].some((signal) => sourceTokens.has(signal))),
    allowed: new Set(['collaborated', 'collaboration', 'collaborative', 'partnered', 'coordinated', 'cross', 'functional', 'functionally']),
    replaceable: new Set(['collaborated', 'collaboration', 'partnered', 'coordinated', 'worked']),
  },
  {
    supports: (sourceTokens) => (['collaborated', 'collaboration', 'partnered', 'coordinated'].some((signal) => sourceTokens.has(signal))
      || (sourceTokens.has('worked') && sourceTokens.has('with') && ['team', 'teams', 'stakeholder', 'stakeholders'].some((signal) => sourceTokens.has(signal))))
      && ['launch', 'launches', 'project', 'projects'].some((signal) => sourceTokens.has(signal)),
    allowed: new Set(['align', 'aligned', 'alignment', 'launch', 'launches', 'priorities', 'to']),
    replaceable: new Set(['launch', 'launches', 'on']),
  },
  {
    supports: (sourceTokens) => ['decreased', 'improved', 'lowered', 'optimized', 'reduced'].some((signal) => sourceTokens.has(signal)),
    allowed: new Set([',', 'decrease', 'decreased', 'decreasing', 'enhance', 'enhanced', 'enhancing', 'improve', 'improved', 'improving', 'lower', 'lowered', 'lowering', 'optimize', 'optimized', 'optimizing', 'reduce', 'reduced', 'reducing', 'strengthen', 'strengthened', 'strengthening']),
    replaceable: new Set(['decreased', 'improved', 'lowered', 'optimized', 'reduced']),
  },
  {
    supports: (sourceTokens) => sourceTokens.has('responsible') && sourceTokens.has('for'),
    allowed: new Set(['deliver', 'delivered', 'delivering', 'provide', 'provided', 'providing']),
    replaceable: new Set(['for', 'responsible']),
  },
];
const INFLECTABLE_REWRITE_TOKENS = new Set([
  ...SUPPORTED_PARAPHRASE_FAMILIES.flatMap((family) => [...family.allowed, ...family.replaceable]),
  'built', 'created', 'developed',
]);

function tokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}][\p{L}\p{N}+#]*/gu) || [];
}

function editTokens(text: string): string[] {
  return (text.match(/[\p{L}][\p{L}\p{N}+#]*|\d+(?:[.,]\d+)?%?|[,.!?;:\/|—–()[\]]+/gu) || []).map((token) => /^\p{Lu}/u.test(token) ? `case:${token.toLowerCase()}` : token.toLowerCase());
}

function employmentRelationshipMarkers(text: string): string[] {
  return [...text.matchAll(/\bworked\s+(at|for|as)\b/gi)].map((match) => match[1].toLowerCase());
}

function tokenRoot(token: string): string {
  if (!token.startsWith('case:')) return token;
  const lower = token.slice(5);
  return INFLECTABLE_REWRITE_TOKENS.has(lower) ? lower : token;
}

function isSupportedTokenEdit(sourceText: string, proposedText: string): boolean {
  const sourceEmploymentMarkers = employmentRelationshipMarkers(sourceText);
  const proposedEmploymentMarkers = employmentRelationshipMarkers(proposedText);
  if (sourceEmploymentMarkers.length !== proposedEmploymentMarkers.length
    || sourceEmploymentMarkers.some((marker, index) => marker !== proposedEmploymentMarkers[index])) return false;
  const source = editTokens(sourceText);
  const proposed = editTokens(proposedText);
  const sourceSet = new Set(tokens(sourceText));
  const proposedSet = new Set(tokens(proposedText));
  const allowedInsertions = new Set<string>();
  const allowedReplacements = new Set<string>();
  for (const family of SUPPORTED_PARAPHRASE_FAMILIES) {
    if (!family.supports(sourceSet)) continue;
    for (const term of family.allowed) allowedInsertions.add(tokenRoot(term));
    if ([...family.allowed].some((term) => proposedSet.has(term))) {
      for (const term of family.replaceable) allowedReplacements.add(tokenRoot(term));
    }
  }

  const sourceRoots = source.map(tokenRoot);
  const proposedRoots = proposed.map(tokenRoot);
  const memo = new Map<string, boolean>();
  const aligns = (sourceIndex: number, proposedIndex: number): boolean => {
    const key = `${sourceIndex}:${proposedIndex}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let result: boolean;
    if (sourceIndex === sourceRoots.length && proposedIndex === proposedRoots.length) result = true;
    else result = Boolean(
      sourceIndex < sourceRoots.length && proposedIndex < proposedRoots.length
        && sourceRoots[sourceIndex] === proposedRoots[proposedIndex]
        && aligns(sourceIndex + 1, proposedIndex + 1)
      || sourceIndex < sourceRoots.length && proposedIndex < proposedRoots.length
        && EQUIVALENT_ACTION_VERB_SUBSTITUTIONS.has(`${sourceRoots[sourceIndex]}>${proposedRoots[proposedIndex]}`)
        && aligns(sourceIndex + 1, proposedIndex + 1)
      || sourceIndex < sourceRoots.length
        && allowedReplacements.has(sourceRoots[sourceIndex])
        && aligns(sourceIndex + 1, proposedIndex)
      || proposedIndex < proposedRoots.length
        && allowedInsertions.has(proposedRoots[proposedIndex])
        && aligns(sourceIndex, proposedIndex + 1),
    );
    memo.set(key, result);
    return result;
  };
  if (aligns(0, 0)) return true;

  // Permit syntax-level professional rewrites only when every non-style anchor
  // remains in the same order and multiplicity. Metrics, entities, skills,
  // qualifiers and relation tokens therefore remain exact anchors.
  const sourcePlain = tokens(sourceText);
  const supportsCollaboration = ['collaborated', 'collaboration', 'partnered', 'coordinated'].some((signal) => sourceSet.has(signal))
    || (sourceSet.has('worked') && sourceSet.has('with') && ['team', 'teams', 'stakeholder', 'stakeholders'].some((signal) => sourceSet.has(signal)));
  const supportsDevelopmentAction = sourcePlain.some((token) => DEVELOPMENT_ACTION_TOKENS.has(token));
  const canonicalAnchors = (text: string): string[] => {
    const plain = tokens(text);
    return plain.flatMap((token, index) => {
      if (token === 'to' && supportsDevelopmentAction && DEVELOPMENT_ACTION_TOKENS.has(plain[index + 1] || '')) return [];
      if (supportsCollaboration && COLLABORATION_ACTION_TOKENS.has(token)) return ['@collaboration'];
      if (supportsDevelopmentAction && DEVELOPMENT_ACTION_TOKENS.has(token)) return ['@development'];
      return [token];
    });
  };
  const sourceNumberSequence = numbers(sourceText);
  const proposedNumberSequence = numbers(proposedText);
  if (sourceNumberSequence.length !== proposedNumberSequence.length || sourceNumberSequence.some((number, index) => number !== proposedNumberSequence[index])) return false;
  const structuralSignature = (text: string) => text.match(/[.;:\/|—–()[\]]/gu) || [];
  const sourceStructure = structuralSignature(sourceText);
  const proposedStructure = structuralSignature(proposedText);
  if (sourceStructure.length !== proposedStructure.length || sourceStructure.some((token, index) => token !== proposedStructure[index])) return false;
  const sourceCommas = (sourceText.match(/,/g) || []).length;
  const proposedCommas = (proposedText.match(/,/g) || []).length;
  if (sourceCommas > 0 && sourceCommas !== proposedCommas) return false;
  const sourceAnchors = canonicalAnchors(sourceText);
  const proposedAnchors = canonicalAnchors(proposedText);
  const relationTokens = new Set(['at', 'for', 'from', 'in', 'into', 'of', 'on', 'to', 'with', 'without', 'under', 'over', 'by']);
  const sourceProperNames = new Set([...sourceText.matchAll(/\b[A-Z][A-Za-z0-9+#.-]*\b/g)].flatMap((match) => {
    const prefix = sourceText.slice(0, match.index || 0);
    const sentenceInitial = !prefix.trim() || /[.!?;•]\s*$/u.test(prefix);
    return sentenceInitial && !/^[A-Z]{2,}$/.test(match[0]) ? [] : [match[0].toLowerCase()];
  }));
  const sourceRelationships = sourceAnchors.filter((token) => relationTokens.has(token) || sourceProperNames.has(token));
  const proposedRelationships = proposedAnchors.filter((token) => relationTokens.has(token) || sourceProperNames.has(token));
  if (sourceRelationships.length !== proposedRelationships.length || sourceRelationships.some((token, index) => token !== proposedRelationships[index])) return false;
  const countsFor = (values: string[]) => values.reduce<Record<string, number>>((counts, token) => ({ ...counts, [token]: (counts[token] || 0) + 1 }), {});
  const sourceCounts = countsFor(sourceAnchors);
  const proposedCounts = countsFor(proposedAnchors);
  return Object.keys(sourceCounts).length === Object.keys(proposedCounts).length
    && Object.entries(sourceCounts).every(([token, count]) => proposedCounts[token] === count);
}

function hasUnsupportedProperNoun(sourceText: string, proposedText: string): boolean {
  const sourceTokens = new Set(tokens(sourceText));
  return [...proposedText.matchAll(/\b[A-Z][A-Za-z0-9+#.-]*\b/g)].some((match) => {
    const token = match[0];
    const prefix = proposedText.slice(0, match.index || 0);
    const isSentenceInitial = (!prefix.trim() || /[.!?;•]\s*$/u.test(prefix)) && !/^[A-Z]{2,}$/.test(token);
    return !isSentenceInitial && !sourceTokens.has(token.toLowerCase());
  });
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
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((text, index) => ({ id: `span-${index + 1}`, text }));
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

export function buildEvidenceMappedResumeTailoringInput(
  resumeText: string,
  requirements: ResumeEvidenceRequirement[],
  evidenceMappings: ResumeEvidenceMapping[],
): ResumeTailoringInput {
  const termByRequirementId = new Map(requirements.map((requirement) => [requirement.id, requirement.term.toLowerCase()]));
  const termsBySpanId = new Map<string, Set<string>>();
  for (const mapping of evidenceMappings) {
    if (mapping.state !== 'supported') continue;
    const term = termByRequirementId.get(mapping.requirementId);
    if (!term) continue;
    for (const spanId of mapping.spanIds) {
      const terms = termsBySpanId.get(spanId) || new Set<string>();
      terms.add(term);
      termsBySpanId.set(spanId, terms);
    }
  }
  const sourceSpans = nonEmptyResumeSpans(resumeText)
    .filter((span) => termsBySpanId.has(span.id))
    .slice(0, 40)
    .map((span) => ({ ...span, text: span.text.slice(0, 700), requirementTerms: [...termsBySpanId.get(span.id)!].slice(0, 8) }));
  return { sourceSpans, requirements: [...new Set(sourceSpans.flatMap((span) => span.requirementTerms || []))] };
}

function nonEmptyResumeSpans(resumeText: string): ResumeTailoringSourceSpan[] {
  const spans = resumeText.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean).map((text, index) => ({ id: `span-${index + 1}`, text }));
  const firstNonEmptyId = spans[0]?.id;
  const firstSectionIndex = spans.findIndex(({ text }) => isSectionHeading(text));
  return spans.filter(({ id, text }, index) => (firstSectionIndex < 0 || index > firstSectionIndex)
    && !looksLikeContact(text)
    && !isSectionHeading(text)
    && !(id === firstNonEmptyId && text.split(/\s+/).length <= 5));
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
    if (hasUnsupportedProperNoun(source.text, proposedText)) { reject('unsupported_token', sourceSpanId); continue; }
    if (UNSUPPORTED_FACT_PATTERNS.some((pattern) => pattern.test(proposedText) && !pattern.test(source.text))) { reject('unsupported_protected_claim', sourceSpanId); continue; }
    if (!isSupportedTokenEdit(source.text, proposedText)) { reject('unsupported_token', sourceSpanId); continue; }

    const requestedRequirementTerms = Array.isArray(candidate.requirementTerms)
      ? candidate.requirementTerms.filter((term): term is string => typeof term === 'string').map((term) => term.toLowerCase()).slice(0, 8)
      : [];
    const spanRequirements = source.requirementTerms?.length ? new Set(source.requirementTerms) : allowedRequirements;
    if (requestedRequirementTerms.some((term) => !spanRequirements.has(term))) { reject('unsupported_requirement', sourceSpanId); continue; }
    const requirementTerms = (requestedRequirementTerms.length ? requestedRequirementTerms : [...spanRequirements]).slice(0, 6);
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

function deterministicFallback(input: ResumeTailoringInput): ResumeTailoringSuggestion[] {
  const raw: ProviderSuggestion[] = [];
  const replacements: Array<[RegExp, string]> = [
    [/^([•◦▪●*\-–—]\s*)?built\b/i, '$1Developed'],
    [/^([•◦▪●*\-–—]\s*)?created\b/i, '$1Developed'],
    [/^([•◦▪●*\-–—]\s*)?worked with\b/i, '$1Collaborated with'],
    [/^([•◦▪●*\-–—]\s*)?improved\b/i, '$1Enhanced'],
  ];
  for (const span of input.sourceSpans) {
    for (const [pattern, replacement] of replacements) {
      if (!pattern.test(span.text)) continue;
      const proposedText = span.text.replace(pattern, replacement);
      raw.push({
        sourceSpanId: span.id,
        proposedText,
        rationale: 'Uses an evidence-preserving professional action verb while keeping the source facts unchanged.',
        requirementTerms: span.requirementTerms || [],
      });
      break;
    }
    if (raw.length >= 3) break;
  }
  return validateResumeTailoringSuggestionsWithDiagnostics(input, raw).accepted;
}

function generationDiagnostics(
  category: ResumeTailoringGenerationDiagnostics['category'],
  attempts: number,
  providerCandidateCount: number,
  acceptedCandidateCount: number,
  rejectionReasons: Partial<Record<RejectionReason, number>>,
  fallbackUsed: boolean,
): ResumeTailoringGenerationDiagnostics {
  return { category, attempts, providerCandidateCount, acceptedCandidateCount, rejectionReasons, fallbackUsed, strategyVersion: 'evidence-map-grounded-v5' };
}

export async function generateResumeTailoringResult(
  input: ResumeTailoringInput,
  environment: ReportProviderEnvironment,
  fetcher: typeof fetch = fetch,
  allowDeterministicFallback = true,
): Promise<ResumeTailoringGenerationResult> {
  if (!input.sourceSpans.length || !input.requirements.length) {
    const category = !input.sourceSpans.length ? 'resume_evidence_insufficient' : 'jd_evidence_mismatch';
    const diagnostics = generationDiagnostics(category, 0, 0, 0, {}, false);
    console.info('resume_tailoring_generation', {
      outcome: 'no_safe_suggestions', category, attempts: 0, providerSuggestionCount: 0,
      acceptedSuggestionCount: 0, rejectionReasons: {},
    });
    return { suggestions: [], diagnostics };
  }
  const { apiKey, apiBase, model } = resolveReportProviderConfig(environment);
  const basePrompt = [
    'Return strict JSON with this shape: {"suggestions":[{"sourceSpanId":"span-1","proposedText":"...","rationale":"...","requirementTerms":["..."]}]}.',
    'The supplied source spans come only from Supported Evidence Map rows. Each span includes the only requirementTerms it may support. Do not use or infer any missing-evidence requirement.',
    'Improve only the supplied resume spans for clarity, ATS readability, and relevance to their bound supported requirement terms.',
    'Every suggestion must cite exactly one sourceSpanId and at least one requirement term bound to that span. Preserve the source meaning. Never invent metrics, employers, titles, leadership, scope, skills, dates, credentials, or achievements.',
    'To pass validation, preserve every factual claim. Ordinary professional wording, grammatical variants, active voice, connectors, and ATS-friendly phrasing are allowed when they do not add a new metric, employer, title, leadership claim, scope, skill, date, credential, or achievement.',
    'Prefer minimal rewrites that keep every other content word and relation-bearing preposition unless grammar requires a safe reordering. Use only these grounded verb families when the source already contains a member: built/developed/created; worked with/collaborated/partnered/coordinated; improved/reduced/optimized; responsible for/delivered. Grammatical inflections are allowed, but do not combine, split, or borrow facts across source spans.',
    'Do not output markdown or HTML. Formatting-only edits are not material suggestions. Never return a suggestion whose rationale says no change is needed. Return at most 6 material suggestions; return an empty array when no safe improvement exists.',
    JSON.stringify(input),
  ].join('\n');
  const aggregateReasons: Partial<Record<RejectionReason, number>> = {};
  let providerCandidateCount = 0;
  let previousFeedback: RejectedCandidate[] = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const retryInstruction = attempt === 2
      ? `\nThis is the single validation retry. Use this candidate-specific validation feedback: ${JSON.stringify(previousFeedback)}. Correct only the listed failures. Return at most 4 minimal rewrites, preserve every source fact, and omit any candidate that cannot be corrected without inventing information.`
      : '';
    const body = { ...buildDeepSeekChatRequest(model, `${basePrompt}${retryInstruction}`), max_tokens: 2400, temperature: 0.2, response_format: { type: 'json_object' as const } };
    let response: Response;
    try {
      response = await fetcher(`${apiBase}/chat/completions`, {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(30_000),
      });
    } catch { throw new Error('resume_ai_provider_unavailable'); }
    if (!response.ok) throw new Error('resume_ai_provider_unavailable');
    try {
      const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
      const raw = parseProviderContent(payload.choices?.[0]?.message?.content);
      providerCandidateCount += raw.length;
      const result = validateResumeTailoringSuggestionsWithDiagnostics(input, raw);
      for (const [reason, count] of Object.entries(result.rejectionReasons)) {
        aggregateReasons[reason as RejectionReason] = (aggregateReasons[reason as RejectionReason] || 0) + Number(count);
      }
      if (result.accepted.length) {
        return { suggestions: result.accepted, diagnostics: generationDiagnostics('validated', attempt, providerCandidateCount, result.accepted.length, aggregateReasons, false) };
      }
      previousFeedback = result.rejectedCandidates;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('resume_ai_')) throw error;
      throw new Error('resume_ai_invalid_response');
    }
  }

  if (allowDeterministicFallback) {
    const fallback = deterministicFallback(input);
    if (fallback.length) {
      return { suggestions: fallback, diagnostics: generationDiagnostics('validated', 2, providerCandidateCount, fallback.length, aggregateReasons, true) };
    }
  }
  const sourceTokenSet = new Set(input.sourceSpans.flatMap((span) => tokens(span.text)));
  const requirementTokenSet = new Set(input.requirements.flatMap((requirement) => tokens(requirement)));
  const jdEvidenceMismatch = requirementTokenSet.size > 0 && ![...requirementTokenSet].some((token) => sourceTokenSet.has(token));
  const category = providerCandidateCount === 0 ? 'provider_empty' : jdEvidenceMismatch ? 'jd_evidence_mismatch' : 'validation_rejected';
  const diagnostics = generationDiagnostics(category, 2, providerCandidateCount, 0, aggregateReasons, false);
  console.info('resume_tailoring_generation', {
    outcome: 'no_safe_suggestions', category, attempts: 2, providerSuggestionCount: providerCandidateCount,
    acceptedSuggestionCount: 0, rejectionReasons: aggregateReasons, rejectedCandidates: previousFeedback,
  });
  return { suggestions: [], diagnostics };
}

export async function generateResumeTailoringSuggestions(
  resumeText: string,
  jobDescription: string,
  environment: ReportProviderEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<ResumeTailoringSuggestion[]> {
  const result = await generateResumeTailoringResult(buildResumeTailoringInput(resumeText, jobDescription), environment, fetcher, false);
  return result.suggestions;
}
