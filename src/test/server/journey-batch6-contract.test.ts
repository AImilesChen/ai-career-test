import { describe, expect, it } from 'vitest';
import {
  buildInterviewFeedback,
  buildInterviewQuestions,
  buildInterviewTurn,
  buildNegotiationScenarios,
  buildNegotiationScripts,
  nextInterviewStatus,
  validateCreateMockInterviewInput,
  validateCreateNegotiationInput,
} from '@/lib/server/journey-batch6';

describe('Batch6 Mock Interview and Negotiation contracts', () => {
  it('creates only 5-8 text questions and never adds voice or outcome inference', () => {
    const input = validateCreateMockInterviewInput({
      career: 'Product Manager', targetId: 'journey_target_12345678', interviewType: 'behavioral', difficulty: 'standard', questionCount: 6,
    });
    const questions = buildInterviewQuestions(input, { roleTitle: 'Senior Product Manager', jdText: 'Lead cross-functional product launches.' });
    expect(questions).toHaveLength(6);
    expect(questions.map((item) => item.promptText).join('\n')).toContain('Product Manager');
    expect(JSON.stringify(questions)).not.toMatch(/voice|video|accent|emotion|personality|hire|offer probability/i);
    expect(() => validateCreateMockInterviewInput({ ...input, questionCount: 4 })).toThrow();
    expect(() => validateCreateMockInterviewInput({ ...input, questionCount: 9 })).toThrow();
  });

  it('returns answer-grounded feedback across exactly four quality dimensions', () => {
    const answer = 'I coordinated product, design, and engineering, then reduced handoff time by 20%.';
    const feedback = buildInterviewFeedback(answer);
    expect(feedback).toMatchObject({ structureCode: expect.any(String), relevanceCode: expect.any(String), specificityCode: expect.any(String), evidenceQualityCode: expect.any(String) });
    expect(feedback.evidenceQuote).toBeTruthy();
    expect(answer).toContain(feedback.evidenceQuote || '');
    expect(JSON.stringify(feedback)).not.toMatch(/personality|emotion|accent|hired|employment outcome/i);
    const sparse = buildInterviewFeedback('I helped.');
    expect(sparse.evidenceQuote).toBeNull();
    expect(sparse.evidenceQualityCode).toBe('insufficient_evidence');
  });

  it('builds an adaptive interviewer follow-up and actionable coaching without exposing the raw answer', () => {
    const answer = 'I coordinated the launch team and delivered the release on time.';
    const turn = buildInterviewTurn(answer, 'Tell me about a launch.', 'Product Manager');
    expect(turn.followUpPrompt).toMatch(/result|changed|measure|impact/i);
    expect(turn.feedback.summary).toBeTruthy();
    expect(turn.feedback.strengths.length).toBeGreaterThan(0);
    expect(turn.feedback.improvements.length).toBeGreaterThan(0);
    expect(turn.followUpPrompt).not.toContain(answer);
    expect(turn.feedback.summary).not.toContain(answer);
    expect(JSON.stringify(turn)).not.toMatch(/personality|emotion|accent|hire probability/i);
  });

  it('enforces the frozen interview state machine', () => {
    expect(nextInterviewStatus('draft', 'start')).toBe('active');
    expect(nextInterviewStatus('active', 'pause')).toBe('paused');
    expect(nextInterviewStatus('paused', 'resume')).toBe('active');
    expect(() => nextInterviewStatus('completed', 'resume')).toThrow(/INVALID_STATE_TRANSITION/);
    expect(() => nextInterviewStatus('active', 'start')).toThrow(/INVALID_STATE_TRANSITION/);
  });

  it('stores negotiation amounts as integer minor units with one ISO 4217 currency', () => {
    const input = validateCreateNegotiationInput({
      caseName: 'Acme Product Operations Negotiation', role: 'Product Operations Lead', level: 'Senior', location: 'New York', currency: 'usd', payPeriod: 'annual',
      baseMinor: 15000000, bonusMinor: 1500000, equityNote: 'Equity details are not known yet.', benefitsNote: 'Health and learning benefit.',
      idealMinor: 16500000, minimumMinor: 15000000, nonCompensationPriorities: 'Scope, start date, and learning support.',
    });
    expect(input.currency).toBe('USD');
    expect(input.baseMinor).toBe(15000000);
    expect(() => validateCreateNegotiationInput({ ...input, baseMinor: 1.5 })).toThrow();
    expect(() => validateCreateNegotiationInput({ ...input, currency: 'US' })).toThrow();
    expect(() => validateCreateNegotiationInput({ ...input, minimumMinor: 17000000 })).toThrow();
  });

  it('builds at least three editable scenarios and scripts without market estimates or delivery', () => {
    const input = validateCreateNegotiationInput({
      caseName: 'Acme negotiation', role: 'Product Manager', level: '', location: '', currency: 'USD', payPeriod: 'annual',
      baseMinor: 15000000, bonusMinor: null, equityNote: '', benefitsNote: '', idealMinor: 16500000, minimumMinor: 15000000,
      nonCompensationPriorities: 'Role scope and review timing.',
    });
    const scenarios = buildNegotiationScenarios(input);
    expect(scenarios.map((item) => item.scenarioType)).toEqual(['accept', 'counter', 'non_cash']);
    expect(scenarios).toHaveLength(3);
    const scripts = buildNegotiationScripts(input, scenarios);
    expect(scripts.map((item) => item.channel).sort()).toEqual(['email', 'phone']);
    expect(scripts.every((item) => item.userEditable)).toBe(true);
    expect(JSON.stringify({ scenarios, scripts })).not.toMatch(/market rate|percentile|benchmark|sendEmail|sendMessage|placeCall|auto.?send/i);
  });
});
