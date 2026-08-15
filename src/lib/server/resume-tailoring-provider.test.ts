import { describe, expect, it, vi } from 'vitest';
import { buildEvidenceMappedResumeTailoringInput, buildResumeTailoringInput, generateResumeTailoringResult, generateResumeTailoringSuggestions, validateResumeTailoringSuggestions } from './resume-tailoring-provider';

const resume = `Ada Lovelace\nada@example.com\n+1 555 123 4567\nExperience\nSoftware Engineer — Analytical Engines\nResponsible for reliable TypeScript services that reduced latency by 35%.\nEducation\nBSc Computer Science`;
const jd = `We need a software engineer with TypeScript, API, and leadership experience.`;
const environment = { DEEPSEEK_API_KEY: 'test-key', DEEPSEEK_BASE_URL: 'https://api.deepseek.com', DEEPSEEK_MODEL: 'deepseek-v4-pro' };

describe('DeepSeek resume tailoring provider', () => {
  it('builds generation input only from supported Evidence Map rows and binds each span to its supported requirements', () => {
    const input = buildEvidenceMappedResumeTailoringInput(
      'Experience\nBuilt customer-facing software.\nUsed Kubernetes in production.',
      [{ id: 'req-1', term: 'software' }, { id: 'req-2', term: 'kubernetes' }],
      [
        { requirementId: 'req-1', spanIds: ['span-2'], state: 'supported' },
        { requirementId: 'req-2', spanIds: ['span-3'], state: 'missing_evidence' },
      ],
    );
    expect(input.requirements).toEqual(['software']);
    expect(input.sourceSpans).toEqual([{ id: 'span-2', text: 'Built customer-facing software.', requirementTerms: ['software'] }]);
    expect(JSON.stringify(input)).not.toContain('Kubernetes');
  });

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
      return Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Delivered reliable TypeScript services that reduced latency by 35%.', rationale: 'Clarifies the responsibility while preserving the measured result.', requirementTerms: ['typescript'] }] }) } }] });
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
    expect(String(request.body)).toContain('preserve every factual claim');
    expect(String(request.body)).toContain('Ordinary professional wording');
    expect(String(request.body)).toContain('Prefer minimal rewrites that keep every other content word and relation-bearing preposition');
    expect(String(request.body)).toContain('built/developed/created');
    expect(String(request.body)).toContain('worked with/collaborated/partnered/coordinated');
    expect(String(request.body)).toContain('when they do not add a new metric, employer, title, leadership claim, scope, skill, date, credential, or achievement');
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

  it('allows ATS-friendly wording changes when the underlying collaboration fact is already supported', () => {
    const input = buildResumeTailoringInput('Experience\nWorked with engineering and design teams on product launches.', 'Seeking cross-functional collaboration with engineering and design.');
    const span = input.sourceSpans.find((item) => item.text.includes('engineering and design'));
    expect(span).toBeDefined();
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span!.id,
      proposedText: 'Collaborated cross-functionally with engineering and design teams on product launches.',
      rationale: 'Uses ATS-friendly collaboration wording without changing the supported work.',
      requirementTerms: ['cross', 'functional', 'collaboration'],
    }])).toHaveLength(1);
  });

  it('allows ordinary professional phrasing without requiring every new word to exist in the source', () => {
    const input = buildResumeTailoringInput('Experience\nWorked with engineering and design teams on product launches.', 'Seeking cross-functional product launch alignment and stakeholder communication.');
    const span = input.sourceSpans.find((item) => item.text.includes('engineering and design'));
    expect(span).toBeDefined();
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span!.id,
      proposedText: 'Partnered cross-functionally with engineering and design teams to align product launch priorities.',
      rationale: 'Uses clearer ATS-friendly wording while preserving the supported collaboration and launch work.',
      requirementTerms: ['cross', 'functional', 'product', 'launch'],
    }])).toHaveLength(1);
  });

  it('allows a syntax-level professional rewrite when the factual anchors and relationships are unchanged', () => {
    const input = buildResumeTailoringInput(
      'Experience\nWorked with product and design teams to build customer-facing software applications.',
      'Seeking customer-facing software application delivery with product and design collaboration.',
    );
    const span = input.sourceSpans.find((item) => item.text.includes('customer-facing'));
    expect(span).toBeDefined();
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span!.id,
      proposedText: 'Partnered with product and design teams, developing customer-facing software applications.',
      rationale: 'Improves ATS readability while preserving the supported teams, work, and application delivery.',
      requirementTerms: ['customer', 'software', 'application', 'product', 'design'],
    }])).toHaveLength(1);
  });

  it('allows safe word-order changes while preserving every fact, count, and relationship marker', () => {
    const input = buildResumeTailoringInput(
      'Experience\nBuilt customer-facing software applications for product teams.',
      'Build customer-facing software applications for product teams.',
    );
    const accepted = validateResumeTailoringSuggestions(input, [{
      sourceSpanId: 'span-2',
      proposedText: 'For product teams, developed customer-facing software applications.',
      rationale: 'Uses active, ATS-friendly phrasing without changing the supported fact.',
      requirementTerms: ['software'],
    }]);
    expect(accepted).toHaveLength(1);
  });

  it('allows only one-for-one equivalent professional action verb replacements', () => {
    for (const [sourceText, proposedText] of [
      ['Developed APIs for customer workflows.', 'Built APIs for customer workflows.'],
      ['Created executive dashboards.', 'Developed executive dashboards.'],
    ]) {
      const input = buildResumeTailoringInput(`Experience\n${sourceText}`, 'Seeking API and dashboard development experience.');
      const span = input.sourceSpans[0];
      expect(validateResumeTailoringSuggestions(input, [{
        sourceSpanId: span.id,
        proposedText,
        rationale: 'Uses an equivalent professional action verb without changing the object or relationship.',
        requirementTerms: [],
      }])).toHaveLength(1);
    }
  });

  it('does not infer collaboration merely from the generic verb worked', () => {
    const input = buildResumeTailoringInput('Experience\nWorked on reliable API services.', 'Seeking API collaboration experience.');
    const span = input.sourceSpans.find((item) => item.text.includes('Worked on'))!;
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span.id,
      proposedText: 'Collaborated cross-functionally on reliable API services.',
      rationale: 'Adds target collaboration wording.',
      requirementTerms: ['collaboration', 'api'],
    }])).toEqual([]);
  });

  it('still rejects unsupported target skills, employers, titles, industries, and scope even when lowercased or sentence-initial', () => {
    const input = buildResumeTailoringInput('Experience\nBuilt reliable TypeScript services.', 'Seeking TypeScript, Kubernetes, healthcare, and platform experience.');
    const span = input.sourceSpans.find((item) => item.text.includes('TypeScript'));
    expect(span).toBeDefined();
    for (const proposedText of [
      'Built reliable TypeScript and Kubernetes services.',
      'Built reliable TypeScript services using kubernetes for healthcare customers at acme.',
      'Google engineer built reliable TypeScript services.',
      'Built reliable TypeScript services for global healthcare customers.',
    ]) {
      expect(validateResumeTailoringSuggestions(input, [{
        sourceSpanId: span!.id,
        proposedText,
        rationale: 'Adds unsupported hard facts.',
        requirementTerms: ['typescript', 'kubernetes', 'healthcare'],
      }])).toEqual([]);
    }
  });

  it('rejects Unicode hard facts, source-token relationship changes, and unsupported paraphrase-family claims', () => {
    const basic = buildResumeTailoringInput('Experience\nBuilt reliable TypeScript services.', 'Seeking TypeScript platform experience.');
    const basicSpan = basic.sourceSpans.find((item) => item.text.includes('TypeScript'))!;
    expect(validateResumeTailoringSuggestions(basic, [{ sourceSpanId: basicSpan.id, proposedText: 'Built reliable TypeScript services. 谷歌工程师。', rationale: 'Adds an employer and title.', requirementTerms: ['typescript'] }])).toEqual([]);

    const relationship = buildResumeTailoringInput('Experience\nEngineer partnered with Google stakeholders.', 'Seeking stakeholder partnership experience.');
    const relationshipSpan = relationship.sourceSpans.find((item) => item.text.includes('Google'))!;
    expect(validateResumeTailoringSuggestions(relationship, [{ sourceSpanId: relationshipSpan.id, proposedText: 'Google engineer partnered with stakeholders.', rationale: 'Changes the employer relationship.', requirementTerms: ['stakeholder'] }])).toEqual([]);

    const collaboration = buildResumeTailoringInput('Experience\nCollaborated with teams.', 'Seeking cross-functional alignment experience.');
    const collaborationSpan = collaboration.sourceSpans.find((item) => item.text.includes('Collaborated'))!;
    expect(validateResumeTailoringSuggestions(collaboration, [{ sourceSpanId: collaborationSpan.id, proposedText: 'Aligned priorities with teams.', rationale: 'Adds an unsupported activity.', requirementTerms: ['alignment'] }])).toEqual([]);

    const saved = buildResumeTailoringInput('Experience\nSaved customer records.', 'Seeking data optimization experience.');
    const savedSpan = saved.sourceSpans.find((item) => item.text.includes('Saved'))!;
    expect(validateResumeTailoringSuggestions(saved, [{ sourceSpanId: savedSpan.id, proposedText: 'Optimized customer records.', rationale: 'Changes the meaning of saved.', requirementTerms: ['optimization'] }])).toEqual([]);
  });

  it('rejects removal of repeated factual qualifiers or negation and relationship-changing prepositions', () => {
    const contractor = buildResumeTailoringInput('Experience\nWorked with Google as a contractor. Worked at Meta as a contractor.', 'Seeking Google and Meta collaboration experience.');
    const contractorSpan = contractor.sourceSpans.find((item) => item.text.includes('contractor'))!;
    expect(validateResumeTailoringSuggestions(contractor, [{ sourceSpanId: contractorSpan.id, proposedText: 'Worked with Google as a contractor. Worked at Meta.', rationale: 'Removes the second employment qualifier.', requirementTerms: ['google'] }])).toEqual([]);

    const negated = buildResumeTailoringInput('Experience\nNo Kubernetes. No Docker.', 'Seeking Kubernetes and Docker production work.');
    const negatedSpan = negated.sourceSpans.find((item) => item.text.includes('Kubernetes'))!;
    expect(validateResumeTailoringSuggestions(negated, [{ sourceSpanId: negatedSpan.id, proposedText: 'No Kubernetes. Docker.', rationale: 'Removes the second negation.', requirementTerms: ['kubernetes'] }])).toEqual([]);

    const relationship = buildResumeTailoringInput('Experience\nDeveloped software for Google.', 'Seeking software development experience.');
    const relationshipSpan = relationship.sourceSpans.find((item) => item.text.includes('Google'))!;
    expect(validateResumeTailoringSuggestions(relationship, [{ sourceSpanId: relationshipSpan.id, proposedText: 'Developed software at Google.', rationale: 'Changes a client relationship into employment.', requirementTerms: ['software'] }])).toEqual([]);

    const responsibility = buildResumeTailoringInput('Experience\nResponsible for reduced support costs.', 'Seeking support cost reduction experience.');
    const responsibilitySpan = responsibility.sourceSpans[0];
    expect(validateResumeTailoringSuggestions(responsibility, [{ sourceSpanId: responsibilitySpan.id, proposedText: 'Reduced support costs.', rationale: 'Upgrades responsibility into a direct achievement.', requirementTerms: ['support'] }])).toEqual([]);

    for (const sourceText of ['Worked at Google with product teams.', 'Worked for Google with product teams.']) {
      const employment = buildResumeTailoringInput(`Experience\n${sourceText}`, 'Seeking cross-functional product collaboration.');
      const employmentSpan = employment.sourceSpans[0];
      expect(validateResumeTailoringSuggestions(employment, [{ sourceSpanId: employmentSpan.id, proposedText: sourceText.replace('Worked', 'Collaborated'), rationale: 'Weakens the employment relationship.', requirementTerms: ['collaboration'] }])).toEqual([]);
    }

    const repeatedEmployment = buildResumeTailoringInput('Experience\nWorked at Google with teams. Worked for Acme.', 'Seeking cross-functional collaboration.');
    const repeatedEmploymentSpan = repeatedEmployment.sourceSpans[0];
    expect(validateResumeTailoringSuggestions(repeatedEmployment, [{ sourceSpanId: repeatedEmploymentSpan.id, proposedText: 'Collaborated at Google with teams. Worked for Acme.', rationale: 'Preserves one marker while weakening another employment relationship.', requirementTerms: ['collaboration'] }])).toEqual([]);
  });

  it('rejects cross-sentence or cross-clause relationship merging through a shared paraphrase family', () => {
    const sentenceInput = buildResumeTailoringInput('Experience\nPartnered with Acme. Partnered at Google.', 'Seeking cross-functional collaboration experience.');
    const sentenceSpan = sentenceInput.sourceSpans.find((item) => item.text.includes('Acme'))!;
    expect(validateResumeTailoringSuggestions(sentenceInput, [{
      sourceSpanId: sentenceSpan.id,
      proposedText: 'Partnered with Acme at Google.',
      rationale: 'Merges two independent facts into a new relationship.',
      requirementTerms: ['collaboration'],
    }])).toEqual([]);

    const clauseInput = buildResumeTailoringInput('Experience\nPartnered with Acme, partnered at Google.', 'Seeking cross-functional collaboration experience.');
    const clauseSpan = clauseInput.sourceSpans.find((item) => item.text.includes('Acme'))!;
    expect(validateResumeTailoringSuggestions(clauseInput, [{
      sourceSpanId: clauseSpan.id,
      proposedText: 'Partnered with Acme at Google.',
      rationale: 'Merges comma-separated independent facts.',
      requirementTerms: ['collaboration'],
    }])).toEqual([]);

    for (const separator of ['—', '–', ':', '/', '|']) {
      const separatedInput = buildResumeTailoringInput(`Experience\nPartnered with Acme ${separator} partnered at Google.`, 'Seeking cross-functional collaboration experience.');
      const separatedSpan = separatedInput.sourceSpans[0];
      expect(validateResumeTailoringSuggestions(separatedInput, [{
        sourceSpanId: separatedSpan.id,
        proposedText: 'Partnered with Acme at Google.',
        rationale: 'Merges structurally separated independent facts.',
        requirementTerms: ['collaboration'],
      }])).toEqual([]);
    }
  });

  it('rejects removed metrics, dates, repeated numbers, and proper-name stemming collisions', () => {
    const metrics = buildResumeTailoringInput('Experience\nImproved revenue 10%.', 'Seeking revenue improvement experience.');
    const metricsSpan = metrics.sourceSpans.find((item) => item.text.includes('revenue'))!;
    expect(validateResumeTailoringSuggestions(metrics, [{ sourceSpanId: metricsSpan.id, proposedText: 'Enhanced revenue.', rationale: 'Removes a metric.', requirementTerms: ['revenue'] }])).toEqual([]);

    const date = buildResumeTailoringInput('Experience\nImproved API reliability in 2024.', 'Seeking API reliability improvement experience.');
    const dateSpan = date.sourceSpans.find((item) => item.text.includes('reliability'))!;
    expect(validateResumeTailoringSuggestions(date, [{ sourceSpanId: dateSpan.id, proposedText: 'Enhanced API reliability.', rationale: 'Removes a date.', requirementTerms: ['api'] }])).toEqual([]);

    const repeated = buildResumeTailoringInput('Experience\nImproved conversion 10% in 10 campaigns.', 'Seeking conversion improvement experience.');
    const repeatedSpan = repeated.sourceSpans.find((item) => item.text.includes('conversion'))!;
    expect(validateResumeTailoringSuggestions(repeated, [{ sourceSpanId: repeatedSpan.id, proposedText: 'Enhanced conversion in 10 campaigns.', rationale: 'Removes one repeated metric.', requirementTerms: ['conversion'] }])).toEqual([]);

    const collision = buildResumeTailoringInput('Experience\nPartnered with United.', 'Seeking collaboration experience.');
    const collisionSpan = collision.sourceSpans.find((item) => item.text.includes('United'))!;
    expect(validateResumeTailoringSuggestions(collision, [{ sourceSpanId: collisionSpan.id, proposedText: 'Collaborated with units.', rationale: 'Replaces an employer with a common noun.', requirementTerms: ['collaboration'] }])).toEqual([]);
  });

  it('allows a conservative responsibility-to-action rewrite without adding a new quality claim', () => {
    const input = buildResumeTailoringInput('Experience\nResponsible for customer support.', 'Seeking customer support delivery experience.');
    const span = input.sourceSpans.find((item) => item.text.includes('customer support'))!;
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span.id,
      proposedText: 'Delivered customer support.',
      rationale: 'Uses a direct action verb while preserving the supported responsibility.',
      requirementTerms: ['customer', 'support'],
    }])).toHaveLength(1);
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span.id,
      proposedText: 'Delivered responsive customer support.',
      rationale: 'Adds an unsupported quality claim.',
      requirementTerms: ['customer', 'support'],
    }])).toEqual([]);
  });

  it('allows evidence-backed result wording within the controlled result family', () => {
    const input = buildResumeTailoringInput('Experience\nImproved API reliability.', 'Seeking API reliability improvement experience.');
    const span = input.sourceSpans.find((item) => item.text.includes('reliability'))!;
    expect(validateResumeTailoringSuggestions(input, [{
      sourceSpanId: span.id,
      proposedText: 'Enhanced API reliability.',
      rationale: 'Uses an equivalent result verb without changing the supported outcome.',
      requirementTerms: ['api', 'reliability'],
    }])).toHaveLength(1);
  });

  it('performs one controlled validation retry and accepts a grounded second response', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [] }) } }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Delivered reliable TypeScript services that reduced latency by 35%.', rationale: 'Clarifies the responsibility while preserving the measured result.', requirementTerms: ['typescript'] }] }) } }] }));
    await expect(generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch)).resolves.toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(String((fetcher.mock.calls[1][1] as RequestInit).body));
    expect(retryBody.messages.some((message: { content?: string }) => message.content?.includes('single validation retry'))).toBe(true);
  });

  it('gives the validation retry candidate-specific rejection feedback instead of blindly repeating the request', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Revolutionized reliable TypeScript services that reduced latency by 35%.', rationale: 'Stronger.', requirementTerms: ['typescript'] }] }) } }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [{ sourceSpanId: 'span-6', proposedText: 'Delivered reliable TypeScript services that reduced latency by 35%.', rationale: 'Clarifies the responsibility while preserving the measured result.', requirementTerms: ['typescript'] }] }) } }] }));
    await expect(generateResumeTailoringSuggestions(resume, jd, environment, fetcher as typeof fetch)).resolves.toHaveLength(1);
    const retryBody = JSON.parse(String((fetcher.mock.calls[1][1] as RequestInit).body));
    const retryPrompt = retryBody.messages.map((message: { content?: string }) => message.content || '').join('\n');
    expect(retryPrompt).toContain('candidate-specific validation feedback');
    expect(retryPrompt).toContain('unsupported_escalation');
    expect(retryPrompt).toContain('span-6');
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

  it('uses a validated deterministic fallback after two empty provider responses and reports privacy-safe diagnostics', async () => {
    const input = buildEvidenceMappedResumeTailoringInput(
      'Experience\nBuilt customer-facing software applications.',
      [{ id: 'req-1', term: 'software' }, { id: 'req-2', term: 'application' }],
      [
        { requirementId: 'req-1', spanIds: ['span-2'], state: 'supported' },
        { requirementId: 'req-2', spanIds: ['span-2'], state: 'supported' },
      ],
    );
    const fetcher = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ suggestions: [] }) } }] }));
    const result = await generateResumeTailoringResult(input, environment, fetcher as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.suggestions).toEqual([expect.objectContaining({
      sourceSpanId: 'span-2',
      proposedText: 'Developed customer-facing software applications.',
      requirementTerms: ['software', 'application'],
    })]);
    expect(result.diagnostics).toEqual(expect.objectContaining({
      category: 'validated',
      attempts: 2,
      providerCandidateCount: 0,
      acceptedCandidateCount: 1,
      fallbackUsed: true,
    }));
    expect(JSON.stringify(result.diagnostics)).not.toContain('customer-facing');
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
