import { resolveReportProviderConfig, type ReportProviderEnvironment } from './report-provider';

export type ResumeHealthCategory = 'consistency' | 'clarity' | 'chronology' | 'duplication' | 'target_context';
export type ResumeHealthSeverity = 'high' | 'medium' | 'low';
export type ResumeHealthFindingDraft = {
  category: ResumeHealthCategory;
  severity: ResumeHealthSeverity;
  code: string;
  title: string;
  detail: string;
  evidence: string[];
  source: 'deterministic' | 'ai';
};

type ProviderFinding = {
  category?: unknown;
  severity?: unknown;
  title?: unknown;
  detail?: unknown;
  evidence?: unknown;
};

const categories = new Set<ResumeHealthCategory>(['consistency', 'clarity', 'chronology', 'duplication', 'target_context']);
const severities = new Set<ResumeHealthSeverity>(['high', 'medium', 'low']);

export function redactResumeHealthInput(text: string): string {
  return text
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email redacted]')
    .replace(/(?:https?:\/\/|www\.|linkedin\.com|github\.com)\S*/gi, '[link redacted]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '[phone redacted]')
    .split(/\r?\n/)
    .filter((line) => !/^\s*\d{1,6}\s+.+\b(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|court|ct)\b/i.test(line))
    .join('\n')
    .slice(0, 24_000);
}

export function selectResumeHealthExcerpts(value: string): string {
  const selected = redactResumeHealthInput(value).split(/\r?\n/).map((line) => line.trim()).filter((line) => {
    if (line.length < 18 || line.length > 420) return false;
    return /^[•●▪◦*-]\s+/.test(line) || /\b(?:19|20)\d{2}\b|\d[%+]\b|\b(?:led|built|created|launched|managed|improved|reduced|increased|designed|developed|delivered|responsible|currently)\b/i.test(line);
  });
  return Array.from(new Set(selected)).slice(0, 40).join('\n').slice(0, 8_000);
}

export function selectJobRequirementExcerpts(value: string): string {
  const selected = redactResumeHealthInput(value).split(/\r?\n|(?<=[.!?])\s+/).map((line) => line.trim()).filter((line) => line.length >= 12 && line.length <= 280);
  return Array.from(new Set(selected)).slice(0, 20).join('\n').slice(0, 4_000);
}

function normalizeCode(title: string, index: number): string {
  const value = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
  return `ai_${value || `finding_${index + 1}`}`;
}

function parseJsonObject(content: string): Record<string, unknown> {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] || content;
  const start = fenced.indexOf('{'), end = fenced.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('resume_health_ai_invalid_response');
  const parsed = JSON.parse(fenced.slice(start, end + 1)) as unknown;
  if (!parsed || typeof parsed !== 'object') throw new Error('resume_health_ai_invalid_response');
  return parsed as Record<string, unknown>;
}

function validateFindings(value: unknown, source: string): ResumeHealthFindingDraft[] {
  if (!Array.isArray(value)) throw new Error('resume_health_ai_invalid_response');
  return value.slice(0, 6).flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as ProviderFinding;
    if (!categories.has(row.category as ResumeHealthCategory)
      || !severities.has(row.severity as ResumeHealthSeverity)
      || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 100
      || typeof row.detail !== 'string' || !row.detail.trim() || row.detail.length > 360
      || !Array.isArray(row.evidence)) return [];
    const evidence = row.evidence.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length >= 4 && entry.length <= 220);
    if (!evidence.length || evidence.some((entry) => !source.toLowerCase().includes(entry.trim().toLowerCase()))) return [];
    return [{
      category: row.category as ResumeHealthCategory,
      severity: row.severity as ResumeHealthSeverity,
      code: normalizeCode(row.title, index),
      title: row.title.trim(),
      detail: row.detail.trim(),
      evidence: evidence.map((entry) => entry.trim()),
      source: 'ai' as const,
    }];
  });
}

export async function generateResumeHealthFindings(
  resumeText: string,
  jobDescription: string,
  environment: ReportProviderEnvironment,
  fetcher: typeof fetch = fetch,
): Promise<ResumeHealthFindingDraft[]> {
  const config = resolveReportProviderConfig(environment);
  const safeResume = selectResumeHealthExcerpts(resumeText);
  const safeJobDescription = selectJobRequirementExcerpts(jobDescription);
  if (!safeResume) return [];
  const source = `${safeResume}\n${safeJobDescription}`;
  const targetInstruction = safeJobDescription
    ? `Extracted target-requirement excerpts are provided after the resume excerpts. You may identify target_context gaps only when supported by an exact quote.\n\nEXTRACTED TARGET REQUIREMENT EXCERPTS:\n${safeJobDescription}`
    : 'No target job description was provided. Do not produce target_context findings or imply role-specific matching.';
  const prompt = `Review the resume for concrete semantic health problems only: internal contradictions, unclear claims, impossible chronology, exact duplication, or role-context gaps when a job description exists.
Do not judge whether the candidate is truthful. Do not invent missing facts, employers, dates, skills, metrics, or job requirements. Do not rewrite the resume. Every finding must include one or more exact evidence quotes from the supplied redacted text. Return JSON only:
{"findings":[{"category":"consistency|clarity|chronology|duplication|target_context","severity":"high|medium|low","title":"short title","detail":"specific explanation","evidence":["exact quote"]}]}
Return at most 6 findings; return {"findings":[]} when no concrete problem is supported.

RESUME EXCERPTS:\n${safeResume}\n\n${targetInstruction}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetcher(`${config.apiBase}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: 'You are a conservative resume diagnostic engine. Output valid JSON only and ground every finding in exact supplied text.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 1400,
        temperature: 0.1,
        thinking: { type: 'disabled' },
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('resume_health_ai_unavailable');
    const body = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('resume_health_ai_invalid_response');
    const findings = validateFindings(parseJsonObject(content).findings, source);
    const declared = parseJsonObject(content).findings;
    if (Array.isArray(declared) && declared.length > 0 && findings.length === 0) throw new Error('resume_health_ai_invalid_response');
    return safeJobDescription ? findings : findings.filter((finding) => finding.category !== 'target_context');
  } catch (error) {
    if (error instanceof Error && error.message === 'resume_health_ai_invalid_response') throw error;
    throw new Error('resume_health_ai_unavailable');
  } finally {
    clearTimeout(timer);
  }
}
