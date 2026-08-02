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

  it('keeps the fixed five-question entitlement visible without making it the primary page message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...activeState, quota: { used: 2, reserved: 0, limit: 5 } }), { status: 200 }));
    render(<CoachClient assessmentId="assessment-1" />);

    expect(await screen.findByText('3 questions remaining')).toBeInTheDocument();
    expect(screen.getByText(/Each submitted question uses one of the five included/i)).toBeInTheDocument();
  });
});
