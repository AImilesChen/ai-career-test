import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GrowthHome, GrowthLibrary, GrowthPlan, GrowthShare } from './GrowthWorkspace';

const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.restoreAllMocks());

const planPayload = {
  plan: { id: 'growth_plan_1', targetCareerId: 'data-analyst', targetCareerLabel: 'Data Analyst', durationDays: 30, cadence: 'balanced', timezone: 'UTC', status: 'active', planVersion: 1, startLocalDate: '2026-07-01', expiresLocalDate: '2026-07-31' },
  items: [{ id: 'growth_item_1', title: 'Map your strongest evidence', phase: 'orient', status: 'not_started', dueLocalDate: '2026-07-02' }],
  reviews: [],
  achievements: [{ badgeCode: 'first_checkin', earnedAt: '2026-07-02T00:00:00Z' }],
  metrics: { actionProgress: 20, momentum: 50 },
};

describe('Career Growth real API interactions', () => {
  it('uses only assessment-backed directions and requires review confirmation before plan creation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ allowanceDays: 30, eligibleCareers: [{ id: 'data-analyst', label: 'Data Analyst' }], plans: [] }))
      .mockImplementationOnce(() => response({ plan: { ...planPayload.plan, status: 'draft' } }));
    const storageSpy = vi.spyOn(Storage.prototype, 'setItem');
    render(<GrowthHome />);
    expect(await screen.findByText('Turn one direction into a practical next step.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a direction' }));
    expect(within(screen.getByLabelText('Career direction')).getAllByRole('option')).toHaveLength(1);
    expect(screen.queryByLabelText('90-day plan')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create my plan' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('I reviewed this direction, duration, and cadence.'));
    fireEvent.click(screen.getByRole('button', { name: 'Create my plan' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][0]).toBe('/v1/growth/plans');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({ targetCareerId: 'data-analyst', durationDays: 30, cadence: 'balanced' });
    expect(storageSpy).not.toHaveBeenCalled();
  });

  it('records only frozen check-in statuses plus optional obstacle and private note', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ checkin: { status: 'in_progress' } }))
      .mockImplementationOnce(() => response({ ...planPayload, items: [{ ...planPayload.items[0], status: 'in_progress' }] }));
    render(<GrowthPlan planId="growth_plan_1" />);
    const trigger = await screen.findByRole('button', { name: 'Record today’s check-in' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Record today’s check-in' });
    expect(within(dialog).getByRole('option', { name: 'In progress' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Done' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Not applicable' })).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Action status'), { target: { value: 'in_progress' } });
    fireEvent.change(within(dialog).getByLabelText('What got in the way? (optional)'), { target: { value: 'time' } });
    fireEvent.change(within(dialog).getByLabelText('Private note (optional)'), { target: { value: 'Blocked by schedule.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save check-in' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({ status: 'in_progress', obstacleCode: 'time', privateNote: 'Blocked by schedule.' });
  });

  it('closes the check-in dialog on Escape and restores trigger focus', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => response(planPayload));
    render(<GrowthPlan planId="growth_plan_1" />);
    const trigger = await screen.findByRole('button', { name: 'Record today’s check-in' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Record today’s check-in' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('sends a confirmed weekly review with frozen private fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ review: { id: 'review_1' } }))
      .mockImplementationOnce(() => response(planPayload));
    render(<GrowthPlan planId="growth_plan_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start review' }));
    fireEvent.change(screen.getByLabelText('What did you complete this week?'), { target: { value: 'Mapped one evidence example.' } });
    fireEvent.click(screen.getByLabelText('Time'));
    fireEvent.change(screen.getByLabelText('Private reflection (optional)'), { target: { value: 'A smaller step helped.' } });
    fireEvent.click(screen.getByLabelText('I reviewed this private weekly record.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save weekly review' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({ weekStart: '2026-07-01', completedActions: 'Mapped one evidence example.', obstacleTags: ['time'], privateReflection: 'A smaller step helped.', nextActionId: 'growth_item_1', confirmed: true });
  });

  it('persists library state with an idempotency key and keeps practice unavailable', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ items: [{ id: 'interview_impact', title: 'Tell me about impact', type: 'common_questions', summary: 'Prepare supported evidence.', intent: 'Assess evidence', structure: 'Situation, action, result', example: 'Example only', pitfalls: [], followups: [], saved: false, completed: false }] }))
      .mockImplementationOnce(() => response({ itemId: 'interview_impact', saved: true, completed: false }));
    render(<GrowthLibrary kind="interview" />);
    expect(await screen.findByRole('heading', { name: 'Interview Library' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Private Practice unavailable' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save privately' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({ itemId: 'interview_impact', saved: true, completed: false });
    expect(new Headers((fetchMock.mock.calls[1][1] as RequestInit).headers).has('Idempotency-Key')).toBe(true);
  });

  it('renders only server-approved share-card fields and a no-details 410 state', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ card: { displayNameMode: 'anonymous', planDuration: 30, actionPhase: 'prepare', achievementCode: 'first_checkin', completionBand: 'building' }, expiresAt: '2026-08-01T00:00:00Z' }));
    const { unmount } = render(<GrowthShare token="valid-token-12345678901234567890123456789012" />);
    expect(await screen.findByText('first checkin')).toBeInTheDocument();
    expect(screen.getByText(/30-day plan/)).toBeInTheDocument();
    expect(screen.queryByText('My private reflection')).not.toBeInTheDocument();
    unmount();
    fetchMock.mockImplementationOnce(() => response({ error: { code: 'SHARE_REVOKED', message: 'This share link is no longer available.' } }, 410));
    render(<GrowthShare token="revoked-token-123456789012345678901234567890" />);
    expect(await screen.findByText('This progress card is no longer available.')).toBeInTheDocument();
  });
});
