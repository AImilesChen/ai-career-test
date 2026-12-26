import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoachClient } from './CoachClient';

const activeState = {
  access: 'active',
  quota: { used: 0, reserved: 0, limit: 5 },
  context: {
    topCareer: 'Data Analyst',
    otherMatches: ['Product Analyst', 'Business Intelligence Analyst'],
    strongestSignal: 'interests',
  },
  sessions: [],
  questions: [],
};

describe('CoachClient guided start', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows career context, guided question starters, output preview, and plain-language privacy copy', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(activeState), { status: 200 }));

    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByRole('heading', { name: 'What would you like help with today?' })).toBeInTheDocument();
    expect(screen.getByText('Data Analyst')).toBeInTheDocument();
    expect(screen.getByText(/Product Analyst · Business Intelligence Analyst/)).toBeInTheDocument();
    expect(screen.getByText(/Your question stays private/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What you will get' })).toBeInTheDocument();
    expect(screen.getByText('A focused response')).toBeInTheDocument();
    expect(screen.getByText('Assessment-informed context')).toBeInTheDocument();
    expect(screen.getByText('Three practical next steps')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your career question' })).toHaveAttribute('placeholder', expect.stringContaining('Data Analyst'));
  });

  it('uses a recommended question without submitting or consuming quota', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(activeState), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    const starter = await screen.findByRole('button', { name: /Which skills should I learn first for Data Analyst/i });
    fireEvent.click(starter);

    expect(screen.getByRole('textbox', { name: 'Your career question' })).toHaveValue('Which skills should I learn first for Data Analyst?');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('announces loading and lets the user retry an initial load failure', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce(new Response(JSON.stringify(activeState), { status: 200 }));

    render(<CoachClient assessmentId="assessment-1" />);

    expect(screen.getByRole('status')).toHaveTextContent(/Loading your career context/i);
    expect(await screen.findByRole('alert')).toHaveTextContent('network unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading Career Coach' }));
    expect(await screen.findByRole('heading', { name: 'What would you like help with today?' })).toBeInTheDocument();
  });

  it('shows a clear recovery path when an active 30-day plan already exists', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...activeState, questions: [{ id: 'coach-1', status: 'answered', answer: 'Start with a small evidence project.', intent_code: 'skill_development' }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'ACTIVE_PLAN_EXISTS', message: 'ACTIVE_PLAN_EXISTS' } }), { status: 409 }));
    render(<CoachClient assessmentId="assessment-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /Add this advice to my 30-day plan/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already have an active plan');
    expect(screen.getByRole('link', { name: 'Open Career Growth' })).toHaveAttribute('href', '/growth');
  });

  it('shows the fixed five-session entitlement and explains the included turns', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...activeState, quota: { used: 2, reserved: 0, limit: 5 } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('3 sessions remaining')).toBeInTheDocument();
    expect(screen.getByText(/Each session includes your opening question, up to one clarification, structured guidance, and one follow-up/i)).toBeInTheDocument();
  });

  it('shows a refresh action for a generating session and a no-debit restart path for a failed session', async () => {
    const generating = {
      ...activeState,
      quota: { used: 1, reserved: 1, limit: 5 },
      sessions: [
        { id: 'coach-generating', intentCode: 'action_planning', state: 'generating', guidance: null, clarificationPrompt: null, clarificationUsed: false, followUpUsed: false, followUpAnswer: null },
        { id: 'coach-failed', intentCode: 'skill_development', state: 'failed', guidance: null, clarificationPrompt: null, clarificationUsed: false, followUpUsed: false, followUpAnswer: null },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(generating), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(generating), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('Generating your structured guidance…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh session status' }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/This failed attempt did not use one of your five sessions/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a new session' })).toBeEnabled();
  });

  it('disables new-session starters when quota is exhausted but keeps an included follow-up usable', async () => {
    const exhausted = {
      ...activeState,
      quota: { used: 5, reserved: 0, limit: 5 },
      sessions: [{ id: 'coach-follow', intentCode: 'skill_development', state: 'follow_up_available', guidance: 'Build one evidence project.', clarificationPrompt: null, clarificationUsed: false, followUpUsed: false, followUpAnswer: null }],
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(exhausted), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('0 sessions remaining')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Which skills should I learn first/i })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Your career question' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Follow-up for coaching session' })).toBeEnabled();
  });

  it('renders a completed session as safe structured read-only history', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      ...activeState,
      quota: { used: 1, reserved: 0, limit: 5 },
      sessions: [{
        id: 'coach-complete', intentCode: 'career_transition', state: 'completed',
        guidance: '**Recommendation:**\nChoose one adjacent role.\n\n1. Compare role tasks\n2. Validate one assumption',
        clarificationPrompt: null, clarificationUsed: false, followUpUsed: true,
        followUpAnswer: '**Example:**\n- Ask about one daily task\n- Record one useful signal',
      }],
    }), { status: 200 }));
    const { container } = render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('Session complete')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recommendation:' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Example:' })).toBeInTheDocument();
    expect(container.querySelectorAll('.safe-structured-text ol > li')).toHaveLength(2);
    expect(container.querySelectorAll('.safe-structured-text ul > li')).toHaveLength(2);
    expect(container).not.toHaveTextContent('**');
    expect(screen.queryByRole('textbox', { name: /Follow-up for coaching session/i })).not.toBeInTheDocument();
  });

  it('starts one structured session instead of submitting a standalone question', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(activeState), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...activeState, quota: { used: 1, reserved: 0, limit: 5 } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Your career question' }), { target: { value: 'Which skills should I learn first?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start my coaching session' }));
    await screen.findByText('4 sessions remaining');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      action: 'start', assessmentId: 'assessment-1', message: 'Which skills should I learn first?',
    });
  });

  it('continues a clarifying session without spending a second session', async () => {
    const clarifying = {
      ...activeState,
      quota: { used: 0, reserved: 0, limit: 5 },
      sessions: [{ id: 'coach-clarify', intentCode: 'needs_clarification', state: 'clarifying', guidance: null, clarificationPrompt: 'Which career outcome matters most right now?', clarificationUsed: false, followUpUsed: false, followUpAnswer: null }],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(clarifying), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...activeState, quota: { used: 1, reserved: 0, limit: 5 } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);
    expect(await screen.findByText('Which career outcome matters most right now?')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Clarification for coaching session' }), { target: { value: 'I want to move into data analysis.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue this session' }));
    await screen.findByText('4 sessions remaining');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      action: 'clarify', assessmentId: 'assessment-1', sessionId: 'coach-clarify', message: 'I want to move into data analysis.',
    });
  });

  it('allows one follow-up in the same answered session without another quota debit', async () => {
    const answered = {
      ...activeState,
      quota: { used: 1, reserved: 0, limit: 5 },
      sessions: [{ id: 'coach-answered', intentCode: 'skill_development', state: 'follow_up_available', guidance: 'Build one small SQL project.', clarificationPrompt: null, clarificationUsed: false, followUpUsed: false, followUpAnswer: null }],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(answered), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...answered, sessions: [{ ...answered.sessions[0], state: 'completed', followUpUsed: true, followUpAnswer: 'Use a public dataset and explain one decision.' }] }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);
    expect(await screen.findByText('4 sessions remaining')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Follow-up for coaching session' }), { target: { value: 'What should the project include?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask my included follow-up' }));
    expect(await screen.findByText('Use a public dataset and explain one decision.')).toBeInTheDocument();
    expect(screen.getByText('4 sessions remaining')).toBeInTheDocument();
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      action: 'follow_up', assessmentId: 'assessment-1', sessionId: 'coach-answered', message: 'What should the project include?',
    });
  });

  it('keeps a failed follow-up beside its composer and retries with the same idempotency key', async () => {
    const answered = {
      ...activeState,
      quota: { used: 1, reserved: 0, limit: 5 },
      sessions: [{ id: 'coach-answered', intentCode: 'interview_preparation', state: 'follow_up_available', guidance: 'Prepare one truthful example.', clarificationPrompt: null, clarificationUsed: false, followUpUsed: false, followUpAnswer: null }],
    };
    const completed = { ...answered, sessions: [{ ...answered.sessions[0], state: 'completed', followUpUsed: true, followUpAnswer: 'Use a concise situation, action, and result.' }] };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(answered), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'COACH_PROVIDER_UNAVAILABLE', message: 'Career Coach is temporarily unavailable.' } }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(completed), { status: 200 }));
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-4111-8111-111111111111');
    render(<CoachClient assessmentId="assessment-1" />);

    const input = await screen.findByRole('textbox', { name: 'Follow-up for coaching session' });
    fireEvent.change(input, { target: { value: 'Can you give me an example?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask my included follow-up' }));

    expect(await screen.findByRole('alert', { name: 'Follow-up could not be prepared' })).toHaveTextContent('included follow-up is still available');
    expect(input).toHaveValue('Can you give me an example?');
    fireEvent.click(screen.getByRole('button', { name: 'Try follow-up again' }));

    const heading = await screen.findByRole('heading', { name: 'Your follow-up guidance' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText('Follow-up used')).toBeInTheDocument();
    const firstHeaders = fetchMock.mock.calls[1][1]?.headers as Record<string, string>;
    const retryHeaders = fetchMock.mock.calls[2][1]?.headers as Record<string, string>;
    expect(firstHeaders['Idempotency-Key']).toBe('11111111-1111-4111-8111-111111111111');
    expect(retryHeaders['Idempotency-Key']).toBe(firstHeaders['Idempotency-Key']);
  });

  it('shows career-specific skills, resources, weekly and daily tasks, completion standards, and alternatives', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      ...activeState,
      questions: [{ id: 'coach-1', status: 'answered', answer: 'Start with role evidence.', intent_code: 'skill_development' }],
    }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByRole('heading', { name: /Data Analyst skill route/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Books, courses, site content, and a project' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your four-week route' })).toBeInTheDocument();
    expect(screen.getByText('Week 1')).toBeInTheDocument();
    expect(screen.getAllByText(/Done when:/i).length).toBeGreaterThanOrEqual(8);
    expect(screen.getAllByText(/If blocked:/i).length).toBeGreaterThanOrEqual(8);
  });

  it('adds the matching advice to a 30-day plan with one explicit click', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ...activeState,
        questions: [{ id: 'coach-1', status: 'answered', answer: 'Start with role evidence.', intent_code: 'skill_development' }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ plan: { id: 'growth-plan-1' } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add this advice to my 30-day plan' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Added to your private 30-day plan');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('/v1/growth/plans');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({
      targetCareerId: 'data-analyst', durationDays: 30, cadence: 'balanced', source: 'coach', assessmentId: 'assessment-1',
    });
    expect(screen.getByRole('link', { name: 'Open my 30-day plan' })).toHaveAttribute('href', '/growth/plans/growth-plan-1');
  });
});
