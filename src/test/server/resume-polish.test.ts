import { describe, expect, it, vi } from 'vitest';
import { buildResumePolishRequest, generateResumePolish, parseResumePolishResponse } from '@/lib/server/resume-polish';

describe('resume AI wording safety', () => {
  const evidence = [
    { id: 'resume_evidence_12345678', evidenceType: 'experience', factText: 'Led roadmap planning at Acme and reduced cycle time by 20%.' },
    { id: 'resume_evidence_87654321', evidenceType: 'skills', factText: 'Product strategy, user research' },
  ];

  it('builds a bounded direct-provider request that forbids invented facts and preserves user choice', () => {
    const request = buildResumePolishRequest('deepseek-v4-pro', evidence);
    expect(request.model).toBe('deepseek-v4-pro');
    expect(request.thinking).toEqual({ type: 'disabled' });
    expect(request.response_format).toEqual({ type: 'json_object' });
    expect(request.max_tokens).toBeLessThanOrEqual(1200);
    const system = String(request.messages[0]?.content);
    expect(system).toMatch(/never invent/i);
    expect(system).toMatch(/employer|company/i);
    expect(system).toMatch(/education/i);
    expect(system).toMatch(/project/i);
    expect(system).toMatch(/skill/i);
    expect(system).toMatch(/number|metric|result/i);
    expect(system).toMatch(/JSON/i);
    expect(system).toMatch(/plain text|no Markdown/i);
    expect(system).toMatch(/return the original/i);
  });

  it('accepts a provider JSON object wrapped in a harmless code fence', () => {
    const content = `\`\`\`json\n${JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: 'Led roadmap planning at Acme, cutting cycle time by 20%.' },
      { evidenceId: evidence[1].id, suggestionText: 'Product strategy and user research' },
    ] })}\n\`\`\``;
    expect(parseResumePolishResponse(content, evidence)).toHaveLength(2);
  });

  it('fails open to the unchanged draft when the provider is unavailable', async () => {
    const fetcher = vi.fn(async () => new Response('{"error":"unavailable"}', { status: 503 }));
    await expect(generateResumePolish(evidence, {
      DEEPSEEK_API_KEY: 'test-key',
      DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
      DEEPSEEK_MODEL: 'deepseek-v4-pro',
    }, fetcher as typeof fetch)).resolves.toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('normalizes harmless emphasis markers so accepted AI wording stays plain text', () => {
    const parsed = parseResumePolishResponse(JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: '**Led** roadmap planning at Acme, cutting cycle time by 20%.' },
      { evidenceId: evidence[1].id, suggestionText: 'Product strategy and **user research**' },
    ] }), evidence);
    expect(parsed.map((item) => item.suggestionText)).toEqual([
      'Led roadmap planning at Acme, cutting cycle time by 20%.',
      'Product strategy and user research',
    ]);
  });

  it('accepts only one bounded rewrite for every supplied evidence id', () => {
    const parsed = parseResumePolishResponse(JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: 'Led roadmap planning at Acme, cutting cycle time by 20%.' },
      { evidenceId: evidence[1].id, suggestionText: 'Product strategy and user research' },
    ] }), evidence);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].evidenceId).toBe(evidence[0].id);
  });

  it('rejects unknown ids, missing entries, and newly invented numeric claims', () => {
    expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: 'Led roadmap planning at Acme and reduced cycle time by 35%.' },
      { evidenceId: evidence[1].id, suggestionText: 'Product strategy and user research' },
    ] }), evidence)).toThrow('resume_polish_unsafe_claim');
    expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: 'Led roadmap planning at Acme.' },
    ] }), evidence)).toThrow('resume_polish_invalid_response');
    expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [
      { evidenceId: evidence[0].id, suggestionText: 'Led roadmap planning at Acme and reduced cycle time by 20%.' },
      { evidenceId: 'resume_evidence_unknown', suggestionText: 'Invented' },
    ] }), evidence)).toThrow('resume_polish_invalid_response');
  });

  it('fails closed on reordered relationships and omitted facts', () => {
    const relationshipEvidence = [{
      id: 'resume_evidence_relationships',
      evidenceType: 'experience',
      factText: 'Managed sales at Acme and interned at Globex for 6 months.',
    }];
    expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [{
      evidenceId: relationshipEvidence[0].id,
      suggestionText: 'Managed sales at Globex and interned at Acme for 6 months.',
    }] }), relationshipEvidence)).toThrow('resume_polish_unsafe_claim');
    expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [{
      evidenceId: relationshipEvidence[0].id,
      suggestionText: 'Managed sales at Acme.',
    }] }), relationshipEvidence)).toThrow('resume_polish_unsafe_claim');
  });

  it('fails closed on newly invented nonnumeric facts and entities', () => {
    const cases = [
      ['Led roadmap planning at Globex and reduced cycle time by 20%.', 'Product strategy and user research'],
      ['Led roadmap planning at Acme in California and reduced cycle time by 20%.', 'Product strategy and user research'],
      ['Led roadmap planning at Acme and reduced cycle time by 20%.', 'Product strategy, user research, Python'],
      ['Led roadmap planning at Acme and reduced cycle time by 20%.', 'Product strategy and MBA user research'],
    ];
    for (const [first, second] of cases) {
      expect(() => parseResumePolishResponse(JSON.stringify({ suggestions: [
        { evidenceId: evidence[0].id, suggestionText: first },
        { evidenceId: evidence[1].id, suggestionText: second },
      ] }), evidence)).toThrow('resume_polish_unsafe_claim');
    }
  });
});

it('treats a role as context and rejects reversed metrics or invented skills',()=>{
 const source=[{id:'experience',evidenceType:'experience',factText:'Reduced costs from 30% to 20%.',targetRole:'Python Developer'}]
 expect(buildResumePolishRequest('test',source).messages[0].content).toContain('audience label')
 for(const suggestionText of ['Reduced costs from 20% to 30%.','Reduced costs from 30% to 20% with Python.']){
  expect(()=>parseResumePolishResponse(JSON.stringify({suggestions:[{evidenceId:'experience',suggestionText}]}),source)).toThrow()
 }
})
