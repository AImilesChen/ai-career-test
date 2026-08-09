import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockInterviewList, MockInterviewSession, NegotiationList, NewMockInterview, NewNegotiationCase, NegotiationCaseEditor } from './Batch6Workspace';

const json = (body: unknown, status = 200, etag?: string) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(etag ? { ETag: etag } : {}) } }));
afterEach(() => vi.restoreAllMocks());

describe('Batch6 private workspace UI', () => {
  it('turns an empty mock interview list into one clear practice next step', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ sessions: [] }));
    render(<MockInterviewList />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading mock interviews…');
    expect(screen.queryByRole('heading', { name: 'No mock interviews yet' })).not.toBeInTheDocument();

    const empty = await screen.findByRole('status', { name: 'No mock interviews yet' });
    expect(within(empty).getByText(/5–8 role-specific text questions/i)).toBeInTheDocument();
    expect(within(empty).getByText(/structure, relevance, specificity, and evidence/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Start a mock interview' })).toHaveAttribute('href', '/workspace/mock-interviews/new');
  });

  it('does not announce an empty mock interview list when loading fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ error: { code: 'REQUEST_FAILED', message: 'Try again.' } }, 500));
    render(<MockInterviewList />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again.');
    expect(screen.queryByRole('heading', { name: 'No mock interviews yet' })).not.toBeInTheDocument();
  });

  it('requires explicit confirmation before deleting a mock interview and removes it from the list', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({ sessions: [{ id: 'mock_delete', career: 'QA interview', interviewType: 'behavioral', questionCount: 6, status: 'active', version: 4 }] }))
      .mockImplementationOnce(() => json({ deleted: true, version: 5 }));

    render(<MockInterviewList />);
    expect(await screen.findByRole('heading', { name: 'QA interview' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Delete QA interview' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('questions, answers, and feedback');
    expect(screen.getByRole('button', { name: 'Delete permanently' })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'QA interview' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'No mock interviews yet' })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('/v1/mock-interviews/mock_delete');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE', body: '{}' });
    expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({ 'If-Match': '"4"', 'X-CSRF-Token': 'csrf-token' });
  });

  it('retains the deletion idempotency key across an ambiguous network retry and restores focus on cancel', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({ sessions: [{ id: 'mock_retry_delete', career: 'Retry interview', interviewType: 'situational', questionCount: 5, status: 'completed', version: 7 }] }))
      .mockRejectedValueOnce(new TypeError('response lost'))
      .mockImplementationOnce(() => json({ deleted: true, version: 8 }));

    render(<MockInterviewList />);
    const trigger = await screen.findByRole('button', { name: 'Delete Retry interview' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Retry interview' })).not.toBeInTheDocument());
    const firstKey = ((fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    const retryKey = ((fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    expect(firstKey).toBeTruthy();
    expect(retryKey).toBe(firstKey);
  });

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

  it('submits a conversational turn once, advances automatically, and shows actionable transcript feedback', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const first = {
      session: { id: 'mock_1', career: 'Product Manager', interviewType: 'behavioral', difficulty: 'standard', status: 'active', currentQuestion: 0, questionCount: 5, version: 2 },
      current: { question: { id: 'question_1', position: 0, kind: 'opening', promptText: 'Tell me about a launch.' }, answer: null, feedback: null }, answered: [], summary: null,
    };
    const second = {
      session: { ...first.session, currentQuestion: 1, version: 3 },
      current: { question: { id: 'question_2', position: 1, kind: 'adaptive_follow_up', promptText: 'What measurable result changed?' }, answer: null, feedback: null },
      answered: [{ question: first.current.question, answer: { answerText: 'I led the launch.' }, feedback: { structureCode: 'developing', relevanceCode: 'focused', specificityCode: 'general', evidenceQualityCode: 'insufficient_evidence', summary: 'Clear ownership; add a measurable result.', strengths: ['You stated your role.'], improvements: ['Add the outcome.'] } }], summary: null,
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json(first, 200, '\"2\"'))
      .mockImplementationOnce(() => json({ saved: true, advanced: true, version: 3 }, 200))
      .mockImplementationOnce(() => json(second, 200, '\"3\"'));
    render(<MockInterviewSession sessionId="mock_1" />);
    fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'I led the launch.' } });
    const submit = screen.getByRole('button', { name: 'Submit answer' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await screen.findByText('What measurable result changed?')).toBeVisible();
    expect(screen.getByText('Clear ownership; add a measurable result.')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({ advance: true });
  });

  it('reuses the same idempotency key when a submitted answer is retried after a network failure', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const active = {
      session: { id: 'mock_retry', career: 'Designer', interviewType: 'behavioral', difficulty: 'standard', status: 'active', currentQuestion: 0, questionCount: 5, version: 2 },
      current: { question: { id: 'question_retry', position: 0, promptText: 'Tell me about a project.' }, answer: null, feedback: null }, answered: [], summary: null,
    };
    const advanced = { ...active, session: { ...active.session, currentQuestion: 1, version: 3 }, current: { question: { id: 'question_next', position: 1, promptText: 'What was the impact?' }, answer: null, feedback: null } };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json(active, 200, '\"2\"'))
      .mockRejectedValueOnce(new TypeError('network lost'))
      .mockImplementationOnce(() => json({ saved: true, advanced: true, version: 3 }, 200))
      .mockImplementationOnce(() => json(advanced, 200, '\"3\"'));
    render(<MockInterviewSession sessionId="mock_retry" />);
    fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'I led the project.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByText('What was the impact?')).toBeVisible();
    const firstKey = ((fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    const retryKey = ((fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    expect(firstKey).toBeTruthy();
    expect(retryKey).toBe(firstKey);
  });

  it('preflights mock interview access before showing any creation fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in required.' } }, 401));
    render(<NewMockInterview />);
    expect(await screen.findByRole('heading', { name: 'Sign in to start a private mock interview.' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Sign in with Google' })).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fworkspace%2Fmock-interviews%2Fnew');
    expect(screen.queryByLabelText('Career or role')).not.toBeInTheDocument();
  });

  it('explains the exact included-plan action when mock interview access is not active', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ error: { code: 'ACTIVE_PLAN_REQUIRED', message: 'Start the included plan.' } }, 403));
    render(<NewMockInterview />);
    expect(await screen.findByRole('heading', { name: 'Start your included Career Growth plan.' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Career Growth' })).toHaveAttribute('href', '/growth');
    expect(screen.queryByLabelText('Career or role')).not.toBeInTheDocument();
  });

  it('turns an empty negotiation list into one clear offer-planning next step', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ cases: [] }));
    render(<NegotiationList />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading negotiation cases…');
    expect(screen.queryByRole('heading', { name: 'No negotiation cases yet' })).not.toBeInTheDocument();

    const empty = await screen.findByRole('status', { name: 'No negotiation cases yet' });
    expect(within(empty).getByText(/organize the exact offer facts and your acceptable range/i)).toBeInTheDocument();
    expect(within(empty).getByText(/accept, counter, and non-cash scenarios/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Plan my response' })).toHaveAttribute('href', '/workspace/negotiations/new');
  });

  it('preflights negotiation access before showing the long form', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ error: { code: 'FEATURE_NOT_INCLUDED', message: 'Pack required.' } }, 403));
    render(<NewNegotiationCase />);
    expect(await screen.findByRole('heading', { name: 'Resume Direction Pack required.' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'View Resume Direction Pack' })).toHaveAttribute('href', '/pricing');
    expect(screen.queryByLabelText('Case name')).not.toBeInTheDocument();
  });

  it('groups negotiation inputs by user task and previews the exact output', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ cases: [] }));
    render(<NewNegotiationCase />);
    expect(await screen.findByRole('group', { name: 'Your offer' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'Your negotiation range' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'What matters besides pay' })).toBeVisible();
    expect(screen.getByText('Offer facts summary')).toBeVisible();
    expect(screen.getByText('Three negotiation scenarios')).toBeVisible();
    expect(screen.getByText('Editable email script')).toBeVisible();
    expect(screen.getByText('Editable phone talking points')).toBeVisible();
    expect(screen.getByText('Nothing is sent automatically.')).toBeVisible();
    expect(screen.queryByText(/integer minor units|ISO 4217/i)).not.toBeInTheDocument();
  });

  it('converts major-unit form values to integer minor units before creating a case', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({ cases: [] }))
      .mockImplementationOnce(() => json({ case: { id: 'neg_1' } }));
    const assign = vi.fn(); Object.defineProperty(window, 'location', { configurable: true, value: { assign } });
    render(<NewNegotiationCase />);
    await screen.findByLabelText('Case name');
    fireEvent.change(screen.getByLabelText('Case name'), { target: { value: 'Acme negotiation' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Product Manager' } });
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.change(screen.getByLabelText('Pay period'), { target: { value: 'annual' } });
    fireEvent.change(screen.getByLabelText('Base pay'), { target: { value: '150000.25' } });
    fireEvent.change(screen.getByLabelText('Ideal target'), { target: { value: '165000.00' } });
    fireEvent.change(screen.getByLabelText('Minimum acceptable'), { target: { value: '150000.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create case' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const request = fetchMock.mock.calls[1][1] as RequestInit;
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
