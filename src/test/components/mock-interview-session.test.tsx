import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockInterviewSession } from '@/components/journey/Batch6Workspace';

const session = {
  etag: '"7"',
  session: {
    career: 'Product Manager',
    interviewType: 'behavioral',
    difficulty: 'standard',
    status: 'active',
    questionCount: 6,
    version: 7,
  },
  current: {
    question: { id: 'q-current', position: 2, promptText: 'How did you align competing stakeholders?' },
    answer: null,
    feedback: null,
  },
  answered: [
    {
      question: { id: 'q-old', position: 0, promptText: 'Tell me about a difficult priority.' },
      answer: { answerText: 'I aligned the team around one measurable outcome.' },
      feedback: { structureCode: 'clear', relevanceCode: 'focused', specificityCode: 'specific', evidenceQualityCode: 'present', summary: 'Clear and focused.', strengths: ['Clear ownership'], improvements: ['Add the result'] },
    },
    {
      question: { id: 'q-latest', position: 1, promptText: 'How did you handle disagreement?' },
      answer: { answerText: 'I listened, clarified constraints, and proposed a shared test.' },
      feedback: { structureCode: 'clear', relevanceCode: 'focused', specificityCode: 'specific', evidenceQualityCode: 'present', summary: 'Strong collaborative approach.', strengths: ['Specific action'], improvements: ['Quantify the outcome'] },
    },
  ],
  summary: null,
};

function response(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ETag: '"7"' } }));
}

describe('MockInterviewSession task-first answer experience', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('makes the answer area discoverable and keeps the current question ahead of prior answers', async () => {
    vi.stubGlobal('fetch', vi.fn(() => response(session)));
    render(<MockInterviewSession sessionId="session-1" />);

    const answer = await screen.findByRole('textbox', { name: 'Your answer' });
    expect(answer).toHaveClass('mock-answer-input');
    expect(answer).toHaveAttribute('placeholder', expect.stringContaining('Type your answer here'));
    expect(screen.getByRole('progressbar', { name: 'Interview progress' })).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByText('Question 3 of 6')).toBeInTheDocument();
    expect(screen.getByText('0 words')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled();

    fireEvent.change(answer, { target: { value: 'I clarified the goal and aligned the team.' } });
    expect(screen.getByText('8 words')).toBeInTheDocument();
    expect(screen.getByText('Draft saved on this device.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeEnabled();

    const currentPanel = screen.getByText('How did you align competing stakeholders?').closest('section');
    const latestFeedback = screen.getByText('Strong collaborative approach.').closest('section');
    expect(currentPanel).not.toBeNull();
    expect(latestFeedback).not.toBeNull();
    const relation = currentPanel!.compareDocumentPosition(latestFeedback!);
    expect(relation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Previous answers and feedback (1)')).toBeInTheDocument();
    expect(screen.getByText('Tell me about a difficult priority.')).not.toBeVisible();
  });

  it('shows a truthful submitting state without clearing the answer', async () => {
    let resolvePost: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return new Promise<Response>((resolve) => { resolvePost = resolve; });
      return response(session);
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem('mock-interview-draft:session-1:q-current:request-key', 'request-1');
    render(<MockInterviewSession sessionId="session-1" />);

    const answer = await screen.findByRole('textbox', { name: 'Your answer' });
    fireEvent.change(answer, { target: { value: 'A specific answer with evidence.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));

    expect(await screen.findByRole('button', { name: 'Submitting…' })).toBeDisabled();
    expect(answer).toBeDisabled();
    expect(answer).toHaveValue('A specific answer with evidence.');

    resolvePost?.(new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });

  it('does not label a pause request as answer submission', async () => {
    const fetchMock = vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return new Promise<Response>(() => undefined);
      return response(session);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MockInterviewSession sessionId="session-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));

    expect(screen.getByText('Updating…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit answer' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Submitting…' })).not.toBeInTheDocument();
  });
});
