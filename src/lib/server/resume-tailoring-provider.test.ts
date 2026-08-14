import { describe, expect, it, vi } from 'vitest';
import { buildResumeTailoringInput, generateResumeTailoringSuggestions, validateResumeTailoringSuggestions } from './resume-tailoring-provider';

const resume = `Ada Lovelace\nada@example.com\n+1 555 123 4567\nExperience\nSoftware Engineer — Analytical Engines\nResponsible for reliable TypeScript services that reduced latency by 35%.\nEducation\nBSc Computer Science`;
const jd = `We need a software engineer with TypeScript, API, and leadership experience.`;
const environment = { DEEPSEEK_API_KEY: 'test-key', DEEPSEEK_BASE_URL: 'https://api.deepseek.com', DEEPSEEK_MODEL: 'deepseek-v4-pro' };

describe('DeepSeek resume tailoring provider', () => {
  it('builds a minimal provider payload without contact data or the raw JD', () => {
    const input = buildResumeTailoringInput(`\n${resume}`, jd);
    const serialized = JSON.stringify(input);
    expect(serialized).not.toContain('Ada Lovelace');
    expect(serialized).not.toContain('ada@example.com');
    expect(serialized).not.toContain('555 123 4567');
    expect(serialized).not.toContain(jd);
    expect(input.sourceSpans.some((span) => span.text.includes('reduced latency by 35%'))).toBe(true);
    expect(input.requirements).toContain('typescript');
    const headed = JSON.stringify(buildResumeTailoringInput('RESUME\nAda Lovelace\n123 Main Street\nExperience\nBuilt reliable TypeScript services.', jd));
    expect(headed).not.toContain('Ada Lovelace');
    expect(headed).not.toContain('123 Main Street');
    const professional = JSON.stringify(buildResumeTailoringInput('RESUME\nAda Lovelace\nSan Francisco, CA\nProfessional Experience\nBuilt reliable TypeScript services.', jd));
    expect(professional).not.toContain('Ada Lovelace');
    expect(professional).not.toContain('San Francisco');
  });

  it('calls only the approved official DeepSeek endpoint with thinking disabled and structured JSON', async () => {
    const fetcher = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      void _input; void _init;
      return Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Improved reliable TypeScript services, reducing latency by 35%.', rationale: 'Clarifies the action and preserves the measured result.', requirementTerms: ['typescript'] }] }) } }] });
    });
    const suggestions = await generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch);
    expect(suggestions).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledWith('https://api.deepseek.com/chat/completions', expect.any(Object));
    const request = fetcher.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.model).toBe('deepseek-v4-pro');
    expect(body.thinking).toEqual({ type: 'disabled' });
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(String(request.body)).not.toContain('ada@example.com');
    expect(String(request.body)).not.toContain('555 123 4567');
    expect(String(request.body)).toContain('may use only tokens that already appear verbatim');
  });

  it('rejects fabricated metrics, unsupported leadership and unsafe markup', () => {
    const input = buildResumeTailoringInput(resume, jd);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Increased revenue by 80%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Led a team delivering reliable TypeScript services and reduced latency by 35%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Mentored engineers while delivering reliable TypeScript services and reducing latency by 35%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Served as team lead for reliable TypeScript services that reduced latency by 35%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Coached engineers while delivering reliable TypeScript services that reduced latency by 35%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Headed a team delivering reliable TypeScript services that reduced latency by 35%.', rationale: 'Stronger.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Built award-winning, globally distributed TypeScript microservices for enterprise clients and reduced latency by 35%.', rationale: 'Invented claims.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Improved AI TypeScript services, reducing latency by 35%.', rationale: 'Invented technology.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Responsible for reliable TypeScript services that reduced latency by 35%.', rationale: 'No actual rewrite.', requirementTerms: [] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: 'Built API-driven TypeScript services and reduced latency by 35%.', rationale: 'Adds a target keyword.', requirementTerms: ['api'] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: 'span-6', proposedText: '<script>alert(1)</script>', rationale: 'Unsafe.', requirementTerms: [] }])).toEqual([]);
  });

  it('rejects formatting-only and explicitly no-change output as non-material', () => {
    const input = buildResumeTailoringInput('Experience\n• Led development of a self-service analytics workspace used by 12,000+ monthly active users.', 'Seeking analytics and user activation experience.');
    const span = input.sourceSpans.find((item) => item.text.includes('self-service analytics'));
    expect(span).toBeDefined();
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: span!.id, proposedText: 'Led development of a self-service analytics workspace used by 12,000+ monthly active users.', rationale: 'No changes needed.', requirementTerms: ['analytics', 'user'] }])).toEqual([]);
    expect(validateResumeTailoringSuggestions(input, [{ sourceSpanId: span!.id, proposedText: '  led development of a self-service analytics workspace used by 12,000+ monthly active users!  ', rationale: 'Formatting only.', requirementTerms: ['analytics', 'user'] }])).toEqual([]);
  });

  it('performs one controlled validation retry and accepts a grounded second response', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [] }) } }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Improved reliable TypeScript services, reducing latency by 35%.', rationale: 'Clarifies the action and preserves the measured result.', requirementTerms: ['typescript'] }] }) } }] }));
    await expect(generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch)).resolves.toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(String((fetcher.mock.calls[1][1] as RequestInit).body));
    expect(retryBody.messages.some((message: { content?: string }) => message.content?.includes('single validation retry'))).toBe(true);
  });

  it('stops after one controlled retry and records rejection reasons without source content', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const fetcher = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      void _input; void _init;
      return Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Led 20 engineers and increased revenue by 80%.', rationale: 'Invented.', requirementTerms: ['leadership'] }] }) } }] });
    });
    await expect(generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch)).resolves.toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('resume_tailoring_generation', expect.objectContaining({ outcome: 'no_safe_suggestions', attempts: 2, providerSuggestionCount: 2, acceptedSuggestionCount: 0, rejectionReasons: expect.objectContaining({ unsupported_number: 2 }) }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('Responsible for reliable TypeScript services');
    log.mockRestore();
  });

  it('records a provider-empty result separately after the single retry', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const fetcher = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [] }) } }] }));
    await expect(generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch)).resolves.toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('resume_tailoring_generation', expect.objectContaining({ category: 'provider_empty', attempts: 2, providerSuggestionCount: 0 }));
    log.mockRestore();
  });

  it('records insufficient parsed resume evidence without calling the provider', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const fetcher = vi.fn();
    await expect(generateResumeTailoringSuggestions('Ada Lovelace\nada@example.com\nExperience', jd, environment, fetcher as typeof fetch)).resolves.toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('resume_tailoring_generation', expect.objectContaining({ category: 'resume_evidence_insufficient', attempts: 0 }));
    log.mockRestore();
  });

  it('records a JD-to-evidence mismatch separately when rejected output has no requirement overlap', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const mismatchJd = 'Seeking Kubernetes healthcare compliance strategy experience.';
    const fetcher = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Built Kubernetes healthcare compliance strategy.', rationale: 'Targets the role.', requirementTerms: ['kubernetes'] }] }) } }] }));
    await expect(generateResumeTailoringSuggestions(resume, mismatchJd, environment, fetcher as typeof fetch)).resolves.toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('resume_tailoring_generation', expect.objectContaining({ category: 'jd_evidence_mismatch', attempts: 2, providerSuggestionCount: 2 }));
    log.mockRestore();
  });
});
