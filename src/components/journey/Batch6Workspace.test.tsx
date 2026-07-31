import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockInterviewSession, NewNegotiationCase, NegotiationCaseEditor } from './Batch6Workspace';

const json = (body: unknown, status = 200, etag?: string) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(etag ? { ETag: etag } : {}) } }));
afterEach(() => vi.restoreAllMocks());

describe('Batch6 private workspace UI', () => {
  it('shows one mock question at a time with only answer-quality feedback', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({
      session: { id: 'mock_1', career: 'Product Manager', interviewType: 'behavioral', difficulty: 'standard', status: 'active', currentQuestion: 1, questionCount: 6, version: 2 },
      current: { question: { id: 'question_2', position: 1, promptText: 'Tell me about a cross-functional decision.' }, answer: null, feedback: null },
      answered: [{ question: { id: 'question_1', position: 0, promptText: 'Tell me about a launch.' }, answer: { answerText: 'I led the launch.' }, feedback: { structureCode: 'developing', relevanceCode: 'focused', specificityCode: 'general', evidenceQualityCode: 'insufficient_evidence', evidenceQuote: null } }],
      etag: '"2"',
    }, 200, '"2"'));
    render(<MockInterviewSession sessionId="mock_1" />);
    expect(await screen.findByText('Question 2 of 6')).toBeVisible();
    expect(screen.getByText('Tell me about a cross-functional decision.')).toBeVisible();
    expect(screen.queryByText('Question 3')).not.toBeInTheDocument();
    expect(screen.getByText(/does not predict an interview or employment outcome/i)).toBeVisible();
    expect(screen.queryByText(/accent|personality|emotion|hire probability/i)).not.toBeInTheDocument();
  });

  it('converts major-unit form values to integer minor units before creating a case', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ case: { id: 'neg_1' } }));
    const assign = vi.fn(); Object.defineProperty(window, 'location', { configurable: true, value: { assign } });
    render(<NewNegotiationCase />);
    fireEvent.change(screen.getByLabelText('Case name'), { target: { value: 'Acme negotiation' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Product Manager' } });
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Pay period'), { target: { value: 'annual' } });
    fireEvent.change(screen.getByLabelText('Base pay'), { target: { value: '150000.25' } });
    fireEvent.change(screen.getByLabelText('Ideal target'), { target: { value: '165000.00' } });
    fireEvent.change(screen.getByLabelText('Minimum acceptable'), { target: { value: '150000.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create case' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toMatchObject({ currency: 'USD', baseMinor: 15000025, idealMinor: 16500000, minimumMinor: 15000000 });
    expect(request.headers).toMatchObject({ 'X-CSRF-Token': 'csrf-token' });
  });

  it('shows all three scenario types, editable script drafts, and no market estimate', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({
      case: { id: 'neg_1', caseName: 'Acme negotiation', role: 'Product Manager', currency: 'USD', payPeriod: 'annual', status: 'active', version: 2 },
      components: [{ componentType: 'base', amountMinor: 15000000, currency: 'USD', note: null }],
      priorities: [{ label: 'Compensation range', rank: 1, idealMinor: 16500000, minimumMinor: 15000000, currency: 'USD' }],
      scenarios: [
        { id: 's1', scenarioType: 'accept', content: { title: 'Accept the offer', talkingPoints: ['Confirm the written terms.'] } },
        { id: 's2', scenarioType: 'counter', content: { title: 'Make a counterproposal', talkingPoints: ['Ask for your stated ideal.'] } },
        { id: 's3', scenarioType: 'non_cash', content: { title: 'Discuss non-cash terms', talkingPoints: ['Discuss role scope.'] } },
      ],
      scripts: [{ id: 'script_1', channel: 'email', scriptText: 'Thank you for the offer. I would like to discuss the terms.', userEditable: true }], etag: '"2"',
    }, 200, '"2"'));
    render(<NegotiationCaseEditor caseId="neg_1" />);
    expect(await screen.findByText('Accept the offer')).toBeVisible();
    expect(screen.getByText('Make a counterproposal')).toBeVisible();
    expect(screen.getByText('Discuss non-cash terms')).toBeVisible();
    expect(screen.getByLabelText('Email script draft')).toBeEnabled();
    expect(screen.getByText(/not sent automatically/i)).toBeVisible();
    expect(screen.getByText(/reliable source is not available/i)).toBeVisible();
  });
});
