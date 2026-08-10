import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewPractice, PracticeEditor, PracticeList } from './PrivatePractice';

const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.restoreAllMocks());

describe('Batch3 P1 private-practice UI repairs', () => {
  it('makes single-question and mock-interview modes visible from the interview workspace', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ practices: [] }))
      .mockImplementationOnce(() => response({ sessions: [] }));
    render(<PracticeList />);
    const modes = await screen.findByRole('region', { name: 'Choose the practice that fits today.' });
    expect(within(modes).getByRole('link', { name: 'Practice one question' })).toHaveAttribute('href', '/workspace/interview-practice/new');
    expect(within(modes).getByRole('link', { name: 'Run a mock interview' })).toHaveAttribute('href', '/workspace/mock-interviews/new');
  });

  it('turns an empty focused-practice list into one clear next step', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ practices: [] }))
      .mockImplementationOnce(() => response({ sessions: [] }));
    render(<PracticeList />);

    const empty = await screen.findByRole('status', { name: 'No saved practices yet' });
    expect(within(empty).getByText(/choose one reviewed question, draft your answer, and use the STAR self-check/i)).toBeInTheDocument();
    expect(within(empty).getByText(/save a private reflection and continue later/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recommended next step' })).toBeVisible();
    const recommendation = screen.getByRole('heading', { name: 'Recommended next step' }).closest('section');
    expect(within(recommendation as HTMLElement).getByRole('link', { name: 'Practice one question' })).toHaveAttribute('href', '/workspace/interview-practice/new');
  });

  it('renders the approved practice dashboard from real saved-state fields', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ practices: [
        { id: 'practice_review', targetId: 'target_1', catalogItemId: 'question_1', catalogItemVersion: 1, questionTitle: 'Tell me about a cross-functional collaboration', questionType: 'behavioral', targetRoleTitle: 'Manager', status: 'active', version: 2, answer: 'I aligned two teams around one launch.', reflection: '', createdAt: '2026-08-08T00:00:00Z', updatedAt: '2026-08-10T00:00:00Z' },
        { id: 'practice_done', targetId: 'target_2', catalogItemId: 'question_2', catalogItemVersion: 1, questionTitle: 'Tell me about a difficult decision', questionType: 'situational', targetRoleTitle: 'Product Manager', status: 'active', version: 3, answer: 'A complete answer.', reflection: 'I would quantify the result.', createdAt: '2026-08-06T00:00:00Z', updatedAt: '2026-08-09T00:00:00Z' },
      ] }))
      .mockImplementationOnce(() => response({ sessions: [
        { id: 'mock_done', career: 'Product Manager', interviewType: 'behavioral', difficulty: 'standard', status: 'completed', currentQuestion: 7, questionCount: 8, version: 9, createdAt: '2026-08-10T12:00:00Z', updatedAt: '2026-08-11T00:00:00Z' },
      ] }));

    render(<PracticeList />);

    const continueHeading = await screen.findByRole('heading', { name: 'Continue where you left off' });
    expect(continueHeading).toBeVisible();
    expect(within(continueHeading.closest('section') as HTMLElement).getByRole('link', { name: 'Add reflection' })).toHaveAttribute('href', '/workspace/interview-practice/practice_review');
    const overview = screen.getByRole('complementary', { name: 'Practice summary' });
    expect(within(overview).getByText('2', { selector: 'strong' })).toBeVisible();
    expect(within(overview).getByText('Focused answers saved')).toBeVisible();
    expect(within(overview).getByText('Mock interviews completed')).toBeVisible();
    expect(within(overview).getByText('Answers without reflection')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Recommended next step' })).toBeVisible();
    const recentHeading = screen.getByRole('heading', { name: 'Recent practice' });
    expect(recentHeading).toBeVisible();
    expect(within(recentHeading.closest('section') as HTMLElement).getByText('Answer saved')).toBeVisible();
    expect(within(recentHeading.closest('section') as HTMLElement).getByText('Reflection saved')).toBeVisible();
    expect(within(recentHeading.closest('section') as HTMLElement).getByText('Completed')).toBeVisible();
    expect(screen.getAllByLabelText('More actions')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Interview preparation guides' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Action links' })).not.toBeInTheDocument();
  });

  it('lets owners delete a mock interview from the recent-practice secondary menu', async () => {
    const confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ practices: [] }))
      .mockImplementationOnce(() => response({ sessions: [
        { id: 'mock_remove', career: 'Product Manager', interviewType: 'behavioral', difficulty: 'standard', status: 'completed', currentQuestion: 6, questionCount: 6, version: 4, createdAt: '2026-08-09T00:00:00Z', updatedAt: '2026-08-10T00:00:00Z' },
      ] }))
      .mockImplementationOnce(() => response({ deleted: true, version: 5 }));

    render(<PracticeList />);

    const recent = (await screen.findByRole('heading', { name: 'Recent practice' })).closest('section') as HTMLElement;
    fireEvent.click(within(recent).getByLabelText('More actions'));
    fireEvent.click(within(recent).getByRole('button', { name: 'Delete interview' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(confirmMock).toHaveBeenCalledWith('Delete this mock interview, including its questions, answers, and feedback? This can’t be undone.');
    expect(fetchMock.mock.calls[2][0]).toBe('/v1/mock-interviews/mock_remove');
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      method: 'DELETE',
      headers: expect.objectContaining({ 'If-Match': '"4"', 'Idempotency-Key': expect.any(String) }),
      body: '{}',
    });
    expect(within(recent).queryByText('Product Manager mock interview')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Review interview' })).not.toBeInTheDocument();
  });

  it('starts from a real reviewed question and allows a manual role when no saved target exists', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ targets: [], questions: [
        { id: 'question_failure', version: 3, title: 'Tell me about a failure and what you learned', interviewType: 'behavioral' },
      ] }))
      .mockImplementationOnce(() => response({ error: { code: 'RESOURCE_NOT_FOUND', message: 'fixture stops before navigation' } }, 404));

    render(<NewPractice />);
    const question = await screen.findByLabelText('Interview question');
    expect(within(question).getByRole('option', { name: 'Tell me about a failure and what you learned — Behavioral' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Public catalog item ID')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Catalog version')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Or enter a role'), { target: { value: 'Product Manager' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start question practice' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][0]).toBe('/v1/interview-practices?include=setup');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      targetId: null,
      manualRole: 'Product Manager',
      catalogItemId: 'question_failure',
      catalogItemVersion: 3,
    });
  });

  it('loads only reusable owner journey targets and submits the selected career or JD target', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ targets: [
        { targetId: 'target_career', targetType: 'career', careerEntryId: 'career_data', roleTitle: 'Data Analyst', companyName: null, version: 1, updatedAt: '2026-07-30T00:00:00.000Z' },
        { targetId: 'target_jd', targetType: 'job', careerEntryId: null, roleTitle: 'Senior Analyst', companyName: 'Acme', version: 2, updatedAt: '2026-07-30T00:00:00.000Z' },
      ], questions: [
        { id: 'interview_impact', version: 2, title: 'Tell me about your biggest impact', interviewType: 'behavioral' },
      ] }))
      .mockImplementationOnce(() => response({ error: { code: 'RESOURCE_NOT_FOUND', message: 'fixture stops before navigation' } }, 404));

    render(<NewPractice initialItem="interview_impact" initialVersion={2} />);

    const target = await screen.findByLabelText('Saved career or job (optional)');
    expect(within(target).getByRole('option', { name: 'Data Analyst — career direction' })).toBeInTheDocument();
    expect(within(target).getByRole('option', { name: 'Senior Analyst at Acme — saved JD' })).toBeInTheDocument();
    fireEvent.change(target, { target: { value: 'target_jd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start question practice' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][0]).toBe('/v1/interview-practices?include=setup');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      targetId: 'target_jd',
      manualRole: null,
      catalogItemId: 'interview_impact',
      catalogItemVersion: 2,
    });
  });

  it('loads reviewed questions through the private setup endpoint instead of a public-page prefetch', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ targets: [], questions: [] }));
    render(<NewPractice />);
    await screen.findByText('No saved career or job yet. Enter a role above to start now.');
    expect(fetchMock).toHaveBeenCalledWith('/v1/interview-practices?include=setup', expect.any(Object));
  });

  it.each([
    ['FEATURE_NOT_INCLUDED', 'Resume Direction Pack is required for private interview practice.', 'View Resume Direction Pack', '/pricing'],
    ['ACTIVE_PLAN_REQUIRED', 'Your Resume Direction Pack is already available. Start or resume its included 90-day Career Growth plan—do not purchase it again.', 'Open Career Growth', '/growth'],
  ] as const)('gives a package-specific recovery path for %s without telling an existing owner to repurchase', async (code, message, linkName, href) => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ error: { code, message: code } }, 403));
    render(<NewPractice initialItem="interview_impact" initialVersion={2} />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', href);
  });

  it('keeps a dedicated save-status rail visible without replacing the editor controls', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({
      practice: { id: 'practice_1', targetId: 'target_job', catalogItemId: 'interview_impact', catalogItemVersion: 1, questionTitle: 'Tell me about your biggest impact', questionType: 'behavioral', targetRoleTitle: 'Senior Analyst', status: 'active', version: 1, answer: '', reflection: '', createdAt: '2026-07-30T00:00:00Z', updatedAt: '2026-07-30T00:00:00Z' },
      versions: [{ version: 1, createdAt: '2026-07-30T00:00:00Z' }],
    }));

    render(<PracticeEditor practiceId="practice_1" />);

    await screen.findByRole('heading', { name: 'Build one structured answer.' });
    expect(screen.getByRole('heading', { name: 'Tell me about your biggest impact' })).toBeVisible();
    expect(screen.getByText('Behavioral · Senior Analyst')).toBeVisible();
    expect(screen.queryByText('interview_impact')).not.toBeInTheDocument();
    const status = screen.getByRole('status');
    expect(status).toHaveClass('practice-save-state', 'practice-save-state-sticky');
    expect(screen.getByLabelText(/Your answer/)).toBeVisible();
    expect(screen.getByLabelText(/Private reflection/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
  });
});
