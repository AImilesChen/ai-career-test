import { fireEvent, render, screen } from '@testing-library/react';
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

  it('keeps the fixed five-question entitlement visible without making it the primary page message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...activeState, quota: { used: 2, reserved: 0, limit: 5 } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('3 questions remaining')).toBeInTheDocument();
    expect(screen.getByText(/Each submitted question uses one of the five included/i)).toBeInTheDocument();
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
