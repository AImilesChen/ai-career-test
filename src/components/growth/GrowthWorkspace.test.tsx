import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GrowthHome, GrowthLibrary, GrowthPlan, GrowthShare } from './GrowthWorkspace';
import { buildCoachValuePlan } from '@/lib/coach-value-plan';

const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.restoreAllMocks());

const planPayload = {
  plan: { id: 'growth_plan_1', targetCareerId: 'data-analyst', targetCareerLabel: 'Data Analyst', durationDays: 30, cadence: 'balanced', timezone: 'UTC', status: 'active', planVersion: 1, startLocalDate: '2026-07-01', expiresLocalDate: '2026-07-31' },
  items: [{ id: 'growth_item_1', title: 'Map your strongest evidence', phase: 'orient', status: 'not_started', dueLocalDate: '2026-07-02' }],
  reviews: [],
  achievements: [{ badgeCode: 'first_checkin', earnedAt: '2026-07-02T00:00:00Z' }],
  currentLocalDate: '2026-07-03',
  checkins: [
    { id: 'checkin-today', itemId: 'growth_item_1', localDate: '2026-07-03', status: 'in_progress', obstacleCode: null, privateNote: '', occurredAt: '2026-07-03T09:00:00Z' },
    { id: 'checkin-yesterday', itemId: 'growth_item_1', localDate: '2026-07-02', status: 'not_started', obstacleCode: 'time', privateNote: 'Made space for tomorrow.', occurredAt: '2026-07-02T09:00:00Z' },
  ],
  metrics: { actionProgress: 20, momentum: 50, completedItems: 0, eligibleItems: 1, activeDays: 2, eligibleMomentumDays: 3 },
};

describe('Career Growth real API interactions', () => {
  it('guides anonymous visitors to sign in instead of claiming their assessment is unsupported', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ error: { code: 'AUTH_REQUIRED', message: 'AUTH_REQUIRED' } }, 401));
    render(<GrowthHome />);
    expect(await screen.findByRole('heading', { name: 'Sign in to use Career Growth.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in with Google' })).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fgrowth');
    expect(screen.queryByText(/not available for this assessment/i)).not.toBeInTheDocument();
  });

  it('shows a safe product preview and purchase path when Growth entitlement is inactive', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ error: { code: 'GROWTH_ENTITLEMENT_INACTIVE', message: 'GROWTH_ENTITLEMENT_INACTIVE' } }, 403));
    render(<GrowthHome />);
    expect(await screen.findByRole('heading', { name: 'Career Growth is ready when you are.' })).toBeInTheDocument();
    expect(screen.getByText(/30-day or 90-day action plan/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review one-time access' })).toHaveAttribute('href', '/pricing');
    expect(screen.getByRole('link', { name: 'Take the free assessment' })).toHaveAttribute('href', '/test');
  });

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
    const confirmation = screen.getByRole('dialog', { name: 'Create this private plan?' });
    expect(within(confirmation).getByText('The plan will be visible only in your account. It does not change your assessment, report, or career match.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][0]).toBe('/v1/growth/plans');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toMatchObject({ targetCareerId: 'data-analyst', durationDays: 30, cadence: 'balanced' });
    expect(storageSpy).not.toHaveBeenCalled();
  });

  it('turns an existing active plan into a truthful growth workspace with the next action and real summaries', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ allowanceDays: 90, eligibleCareers: [{ id: 'data-analyst', label: 'Data Analyst' }], plans: [planPayload.plan] }))
      .mockImplementationOnce(() => response({
        ...planPayload,
        items: [
          { ...planPayload.items[0], status: 'done' },
          { id: 'growth_item_2', title: 'Review two current role descriptions', phase: 'validate', status: 'in_progress', dueLocalDate: '2026-07-04' },
        ],
        reviews: [{ id: 'review_1', weekIndex: 1, weekStart: '2026-07-01', completedActions: 'Mapped evidence.', obstacleTags: [], privateReflection: '', nextActionId: 'growth_item_2', version: 1 }],
        metrics: { actionProgress: 50, momentum: 50, completedItems: 1, eligibleItems: 2, activeDays: 2, eligibleMomentumDays: 3 },
      }));

    render(<GrowthHome />);

    const continueLink = await screen.findByRole('link', { name: 'Continue active plan' });
    expect(continueLink).toHaveAttribute('href', '/growth/plans/growth_plan_1');
    expect(screen.queryByRole('button', { name: 'Choose a direction' })).not.toBeInTheDocument();
    await screen.findByText('Review two current role descriptions');
    const currentPlan = screen.getByRole('region', { name: 'Current active plan' });
    expect(currentPlan).toHaveTextContent('Data Analyst');
    expect(currentPlan).toHaveTextContent('1 of 2 actions completed');
    expect(currentPlan).toHaveTextContent('Review two current role descriptions');
    expect(currentPlan).toHaveTextContent('Latest check-in · 2026-07-03');
    expect(screen.getByRole('link', { name: 'Add today’s check-in' })).toHaveAttribute('href', '/growth/plans/growth_plan_1#today-check-in');
    expect(screen.getByRole('link', { name: 'View plan actions' })).toHaveAttribute('href', '/growth/plans/growth_plan_1#today-check-in');
    expect(screen.getByRole('link', { name: 'Start a review' })).toHaveAttribute('href', '/growth/plans/growth_plan_1#weekly-review');
    const snapshot = screen.getByRole('region', { name: 'Your growth snapshot' });
    expect(within(snapshot).getByText('Actions completed').parentElement).toHaveTextContent('Actions completed1');
    expect(within(snapshot).getByText('In progress').parentElement).toHaveTextContent('In progress1');
    expect(within(snapshot).getByText('Recent check-ins').parentElement).toHaveTextContent('Recent check-ins2');
    expect(within(snapshot).getByText('Review').parentElement).toHaveTextContent('Review1');
    expect(screen.getByRole('link', { name: 'Open Career Library' })).toHaveAttribute('href', '/growth/library');
    expect(screen.getByRole('link', { name: 'Open Interview Library' })).toHaveAttribute('href', '/growth/interview-library');
  });

  it('shows saved Coach completion standards and fallback actions only for Coach-created plans', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({
        ...planPayload,
        coachValuePlan: buildCoachValuePlan('data-analyst'),
        items: [{ ...planPayload.items[0], sequence: 1, rationaleCode: 'coach_route_1', title: 'Review three current Data Analyst role descriptions' }],
      }))
      .mockImplementationOnce(() => response({ links: [] }));
    render(<GrowthPlan planId="growth_plan_1" />);
    expect(await screen.findByText('Done when:', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('If blocked:', { exact: false })).toBeInTheDocument();
  });

  it('separates today’s check-in from completed actions and reopens without creating today’s record', async () => {
    const doneItem = { id: 'growth_item_done', title: 'Define what good progress looks like', phase: 'orient', status: 'done', dueLocalDate: '2026-07-02' };
    const openItem = { id: 'growth_item_open', title: 'Map transferable evidence', phase: 'orient', status: 'in_progress', dueLocalDate: '2026-07-04' };
    const initial = {
      ...planPayload,
      items: [doneItem, openItem],
      checkins: [{ id: 'done-yesterday', itemId: doneItem.id, localDate: '2026-07-02', status: 'done', obstacleCode: null, privateNote: '', occurredAt: '2026-07-02T09:00:00Z' }],
      metrics: { actionProgress: 100, momentum: 33, completedItems: 1, eligibleItems: 1, activeDays: 1, eligibleMomentumDays: 3 },
    };
    const reopened = { ...initial, items: [{ ...doneItem, status: 'in_progress' }, openItem] };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(initial))
      .mockImplementationOnce(() => response({ links: [] }))
      .mockImplementationOnce(() => response({ item: { ...doneItem, status: 'in_progress' } }))
      .mockImplementationOnce(() => response(reopened));
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<GrowthPlan planId="growth_plan_1" />);

    expect(await screen.findByRole('status', { name: 'Today’s check-in status' })).toHaveTextContent('Not checked in today');
    const progress = screen.getByRole('region', { name: 'Private progress summary' });
    expect(within(progress).getAllByRole('article')[0]).toHaveTextContent(/1 of 2.*actions completed/);
    expect(within(progress).getAllByRole('article')[1]).toHaveTextContent(/1 of 3.*days checked in/);
    const today = screen.getByRole('region', { name: 'Actions available today' });
    expect(within(today).getByText(openItem.title)).toBeInTheDocument();
    expect(within(today).queryByText(doneItem.title)).not.toBeInTheDocument();
    const completed = screen.getByRole('region', { name: 'Completed actions' });
    expect(within(completed).getByText(doneItem.title)).toBeInTheDocument();
    expect(within(completed).getByText('Completed on 2026-07-02')).toBeInTheDocument();
    fireEvent.click(within(completed).getByRole('button', { name: `Reopen action: ${doneItem.title}` }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls[2][0]).toBe(`/v1/growth/plans/growth_plan_1/items/${doneItem.id}/reopen`);
    expect(JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body))).toEqual({ confirmed: true });
    expect(screen.getByRole('region', { name: 'Actions available today' })).toHaveTextContent(doneItem.title);
    expect(screen.getByRole('status', { name: 'Today’s check-in status' })).toHaveTextContent('Not checked in today');
  });

  it('records only frozen check-in statuses plus optional obstacle and private note', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ links: [] }))
      .mockImplementationOnce(() => response({ checkin: { status: 'in_progress' } }))
      .mockImplementationOnce(() => response({ ...planPayload, items: [{ ...planPayload.items[0], status: 'in_progress' }] }));
    render(<GrowthPlan planId="growth_plan_1" />);
    const trigger = await screen.findByRole('button', { name: 'Check in: Map your strongest evidence' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Record today’s check-in' });
    expect(within(dialog).getByRole('option', { name: 'Made progress' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Blocked' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Done' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('This action is fully complete')).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Not applicable' })).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Action status'), { target: { value: 'in_progress' } });
    fireEvent.change(within(dialog).getByLabelText('What got in the way? (optional)'), { target: { value: 'time' } });
    fireEvent.change(within(dialog).getByLabelText('Private note (optional)'), { target: { value: 'Blocked by schedule.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save check-in' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body))).toEqual({ status: 'in_progress', obstacleCode: 'time', privateNote: 'Blocked by schedule.' });
  });

  it('lets the user choose any action, confirms the save, shows today and history, and names the next step', async () => {
    const secondItem = { id: 'growth_item_2', title: 'Review two job descriptions', phase: 'validate', status: 'not_started', dueLocalDate: '2026-07-04' };
    const initial = { ...planPayload, items: [planPayload.items[0], secondItem] };
    const saved = {
      ...initial,
      items: [planPayload.items[0], { ...secondItem, status: 'done' }],
      checkins: [
        { id: 'checkin-new', itemId: secondItem.id, localDate: '2026-07-03', status: 'done', obstacleCode: null, privateNote: '', occurredAt: '2026-07-03T10:00:00Z' },
        ...planPayload.checkins,
      ],
    };
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(initial))
      .mockImplementationOnce(() => response({ links: [] }))
      .mockImplementationOnce(() => response({ checkin: saved.checkins[0] }))
      .mockImplementationOnce(() => response(saved));

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<GrowthPlan planId="growth_plan_1" />);
    expect(await screen.findByRole('heading', { name: 'Choose what to work on today' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Today’s check-in status' })).toHaveTextContent('Checked in today · 1 action updated');
    fireEvent.click(screen.getByRole('button', { name: 'Check in: Review two job descriptions' }));
    const dialog = screen.getByRole('dialog', { name: 'Record today’s check-in' });
    fireEvent.click(within(dialog).getByLabelText('This action is fully complete'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save check-in' }));

    expect(await screen.findByRole('status', { name: 'Check-in saved' })).toHaveTextContent('Saved for today');
    expect(screen.getByRole('region', { name: 'Today’s records' })).toHaveTextContent('Review two job descriptions');
    expect(screen.getByRole('region', { name: 'Check-in history' })).not.toHaveTextContent('Made space for tomorrow.');
    fireEvent.click(within(screen.getByRole('region', { name: 'Check-in history' })).getByRole('button', { name: 'View history' }));
    expect(screen.getByRole('region', { name: 'Check-in history' })).toHaveTextContent('Made space for tomorrow.');
    expect(screen.queryByRole('region', { name: 'Your next step' })).not.toBeInTheDocument();
    expect(screen.getByText('You completed an action today. That is real progress.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Today’s records' })).queryByRole('button', { name: 'Edit: Review two job descriptions' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Completed actions' })).toHaveTextContent('Review two job descriptions');
  });

  it('keeps one recommended check-in action and hides history until requested', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ links: [] }));

    render(<GrowthPlan planId="growth_plan_1" />);

    const itemCheckin = await screen.findByRole('button', { name: 'Check in: Map your strongest evidence' });
    expect(itemCheckin).toHaveClass('btn-primary');
    expect(screen.queryByRole('button', { name: 'Record today’s check-in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your next step' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Check-in history' })).not.toHaveTextContent('Made space for tomorrow.');
    expect(screen.getByRole('button', { name: 'View history' })).toBeInTheDocument();
  });

  it('filters expanded history and reveals older records in bounded batches', async () => {
    const secondItem = { id: 'growth_item_2', title: 'Review two job descriptions', phase: 'validate', status: 'in_progress', dueLocalDate: '2026-07-04' };
    const history = Array.from({ length: 12 }, (_, index) => ({
      id: `history-${index}`,
      itemId: index % 2 ? secondItem.id : 'growth_item_1',
      localDate: `2026-06-${String(30 - index).padStart(2, '0')}`,
      status: index % 3 === 0 ? 'done' : 'in_progress',
      obstacleCode: null,
      privateNote: `History note ${index + 1}`,
      occurredAt: `2026-06-${String(30 - index).padStart(2, '0')}T09:00:00Z`,
    }));
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ ...planPayload, items: [planPayload.items[0], secondItem], checkins: [planPayload.checkins[0], ...history] }))
      .mockImplementationOnce(() => response({ links: [] }));

    render(<GrowthPlan planId="growth_plan_1" />);
    await screen.findByRole('heading', { name: 'Choose what to work on today' });
    fireEvent.click(within(screen.getByRole('region', { name: 'Check-in history' })).getByRole('button', { name: 'View history' }));

    expect(screen.getByLabelText('History time range')).toHaveValue('7');
    expect(screen.getAllByText(/History note/)).toHaveLength(4);
    fireEvent.change(screen.getByLabelText('History time range'), { target: { value: 'all' } });
    expect(screen.getAllByText(/History note/)).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Load more history' }));
    expect(screen.getAllByText(/History note/)).toHaveLength(12);
    fireEvent.change(screen.getByLabelText('History action'), { target: { value: secondItem.id } });
    fireEvent.change(screen.getByLabelText('History status'), { target: { value: 'done' } });
    expect(screen.getByText('History note 4')).toBeInTheDocument();
    expect(screen.queryByText('History note 1')).not.toBeInTheDocument();
  });

  it('closes the check-in dialog on Escape and restores trigger focus', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => response(planPayload));
    render(<GrowthPlan planId="growth_plan_1" />);
    const trigger = await screen.findByRole('button', { name: 'Check in: Map your strongest evidence' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Record today’s check-in' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('traps keyboard focus inside the check-in dialog', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => response(planPayload));
    render(<GrowthPlan planId="growth_plan_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check in: Map your strongest evidence' }));
    const dialog = screen.getByRole('dialog', { name: 'Record today’s check-in' });
    const close = within(dialog).getByRole('button', { name: 'Close check-in' });
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(close).toHaveFocus();
    close.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(cancel).toHaveFocus();
  });

  it('sends a confirmed weekly review with frozen private fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ links: [] }))
      .mockImplementationOnce(() => response({ review: { id: 'review_1' } }))
      .mockImplementationOnce(() => response(planPayload));
    render(<GrowthPlan planId="growth_plan_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start review' }));
    fireEvent.change(screen.getByLabelText('What did you complete this week?'), { target: { value: 'Mapped one evidence example.' } });
    fireEvent.click(screen.getByLabelText('Time'));
    fireEvent.change(screen.getByLabelText('What do you want to remember from this week? (optional)'), { target: { value: 'A smaller step helped.' } });
    fireEvent.click(screen.getByLabelText('I reviewed this private weekly record.'));
    fireEvent.click(screen.getByRole('button', { name: 'Save weekly review' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body))).toMatchObject({ weekStart: '2026-07-01', completedActions: 'Mapped one evidence example.', obstacleTags: ['time'], privateReflection: 'A smaller step helped.', nextActionId: 'growth_item_1', confirmed: true });
  });

  it('renders a compact directory card that opens the reviewed detail before private practice', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ items: [{ id: 'interview_impact', slug: 'tell-me-about-impact', version: 3, title: 'Tell me about impact', type: 'behavioral', summary: 'Assess supported evidence.', intent: 'Assess supported evidence', structure: 'Situation, action, result', skillTags: ['impact', 'ownership', 'evidence'], evidencePrompts: ['What changed because of your action?'], pitfalls: ['Unsupported claims'], saved: false, completed: false }] }))
      .mockImplementationOnce(() => response({ itemId: 'interview_impact', saved: true, completed: false }))
      .mockImplementationOnce(() => response({ itemId: 'interview_impact', saved: true, completed: true }));
    render(<GrowthLibrary kind="interview" />);
    expect(await screen.findByRole('heading', { name: 'Interview Library' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View guide' })).toHaveAttribute('href', '/interview-prep/tell-me-about-impact');
    expect(screen.queryByRole('link', { name: 'Practice this question' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View my practices' })).toHaveAttribute('href', '/workspace/interview-practice');
    expect(screen.getByRole('link', { name: 'Start text mock interview' })).toHaveAttribute('href', '/workspace/mock-interviews/new');
    expect(screen.getByText(/Private Interview Practice is included with Resume Direction Pack\./)).toBeInTheDocument();
    expect(screen.queryByText('Private practice is not available yet.')).not.toBeInTheDocument();
    expect(screen.getByText('impact')).toBeInTheDocument();
    expect(screen.getByText('ownership')).toBeInTheDocument();
    expect(screen.getByText('evidence')).toBeInTheDocument();
    expect(screen.queryByText('What changed because of your action?')).not.toBeInTheDocument();
    expect(screen.queryByText('Unsupported claims')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save privately' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({ itemId: 'interview_impact', saved: true, completed: false });
    expect(new Headers((fetchMock.mock.calls[1][1] as RequestInit).headers).has('Idempotency-Key')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Mark complete' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body))).toEqual({ itemId: 'interview_impact', saved: true, completed: true });
    expect(screen.getByRole('button', { name: 'Completed privately' })).toBeInTheDocument();
  });

  it('falls back safely when an interview detail slug is missing or malformed', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ items: [
      { id: 'missing_slug', version: 1, title: 'Missing slug', type: 'behavioral', summary: 'Reviewed guidance.', saved: false, completed: false },
      { id: 'unsafe_slug', slug: '../workspace?private=1', version: 1, title: 'Unsafe slug', type: 'situational', summary: 'Reviewed guidance.', saved: false, completed: false },
    ] }));

    render(<GrowthLibrary kind="interview" />);

    const links = await screen.findAllByRole('link', { name: 'View guide' });
    expect(links).toHaveLength(2);
    links.forEach((link) => expect(link).toHaveAttribute('href', '/interview-prep'));
  });

  it('shows direction recommendations, private learning progress, saved/completed state, and recent practice', async () => {
    const items = Array.from({ length: 10 }, (_, index) => ({
      id: `interview_${index}`,
      version: 2,
      title: `Interview guide ${index + 1}`,
      type: ['behavioral', 'situational', 'role-specific', 'self-check'][index % 4],
      summary: 'Reviewed guidance.',
      intent: 'Assess evidence.',
      structure: 'Situation, action, result.',
      careerTags: ['all-careers', 'data-analyst'],
      saved: index === 0,
      completed: index < 3,
    }));
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({
      items,
      personalization: {
        careerDirectionId: 'data-analyst',
        careerDirectionLabel: 'Data Analyst',
        matchType: 'career',
        recommendedItemIds: items.slice(0, 8).map((item) => item.id),
      },
      progress: { completed: 3, total: 10 },
      recentPractices: [{ id: 'practice_1', catalogItemId: 'interview_0', title: 'Interview guide 1', status: 'active', updatedAt: '2026-08-02T10:00:00Z' }],
    }));

    render(<GrowthLibrary kind="interview" />);

    expect(await screen.findByRole('heading', { name: 'Recommended for Data Analyst' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Recommended interview guides' })).getAllByRole('link')).toHaveLength(8);
    expect(screen.getByText('3 of 10 completed')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recent private practice' })).toHaveTextContent('Interview guide 1');
    expect(screen.getByRole('link', { name: 'Continue recent practice' })).toHaveAttribute('href', '/workspace/interview-practice/practice_1');
    expect(screen.getByRole('button', { name: 'Saved privately' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Completed privately' })).toHaveLength(3);
  });

  it('explains the all-careers fallback and never renders an empty recommendation state', async () => {
    const items = Array.from({ length: 6 }, (_, index) => ({ id: `all_${index}`, version: 1, title: `All careers ${index + 1}`, type: 'behavioral', summary: 'Reviewed guidance.', intent: 'Assess evidence.', structure: 'Situation, action, result.', careerTags: ['all-careers'], saved: false, completed: false }));
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({
      items,
      personalization: { careerDirectionId: 'sustainability-coordinator', careerDirectionLabel: 'Sustainability Coordinator', matchType: 'all-careers', recommendedItemIds: items.map((item) => item.id) },
      progress: { completed: 0, total: 6 },
      recentPractices: [],
    }));

    render(<GrowthLibrary kind="interview" />);

    expect(await screen.findByRole('heading', { name: 'Recommended for Sustainability Coordinator' })).toBeInTheDocument();
    expect(screen.getByText('No exact direction match yet, so these reviewed all-careers guides are recommended.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Recommended interview guides' })).getAllByRole('link')).toHaveLength(6);
  });

  it('uses the frozen safe empty states instead of placeholder library content', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => response({ items: [] }));
    const { unmount } = render(<GrowthLibrary kind="career" />);
    expect(await screen.findByText('No reviewed career guides are available yet.')).toBeInTheDocument();
    expect(screen.getByText('We do not publish placeholder career advice. Reviewed guides will appear here after editorial and compliance approval.')).toBeInTheDocument();
    unmount();
    render(<GrowthLibrary kind="interview" />);
    expect(await screen.findByText('No reviewed interview guides are available yet.')).toBeInTheDocument();
    expect(screen.queryByText('Private practice is not available yet.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start private practice' })).toHaveAttribute('href', '/workspace/interview-practice/new');
    expect(screen.queryByText(/versioned PRD\/API patch/i)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('creates a share link only after the frozen preview confirmation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ links: [] }))
      .mockImplementationOnce(() => response({ share: { url: '/growth/share/token-123' } }))
      .mockImplementationOnce(() => response({ shares: [] }));
    render(<GrowthPlan planId="growth_plan_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Choose card fields' }));
    expect(screen.getByRole('heading', { name: 'Review this share card before creating a link.' })).toBeInTheDocument();
    const create = screen.getByRole('button', { name: 'Create share link' });
    expect(create).toBeDisabled();
    fireEvent.click(screen.getByLabelText('I understand that the selected card fields will be visible to anyone who has this link.'));
    fireEvent.click(create);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const body = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(body).toMatchObject({ confirmed: true, previewConfirmationVersion: 'growth-share-preview-v1' });
    expect(body.fields).toEqual(['planDuration', 'achievementCode']);
    expect(screen.getByDisplayValue('http://localhost:3000/growth/share/token-123')).toBeInTheDocument();
  });

  it('shows only a dismissible low-intrusion action-link summary without private body text', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response(planPayload))
      .mockImplementationOnce(() => response({ links: [{ id: 'link_1', sourceId: 'practice_1', growthPlanId: 'growth_plan_1', growthActionId: 'growth_item_1', label: 'Practice concise impact answer', actionTitle: 'Map your strongest evidence', answer: 'must never render', reflection: 'must never render' }] }));
    render(<GrowthPlan planId="growth_plan_1" />);
    const summary = await screen.findByRole('region', { name: 'Linked private practices' });
    expect(within(summary).getByText('Practice concise impact answer')).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'Open private practice' })).toHaveAttribute('href', '/workspace/interview-practice/practice_1');
    expect(screen.queryByText('must never render')).not.toBeInTheDocument();
    fireEvent.click(within(summary).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('region', { name: 'Linked private practices' })).not.toBeInTheDocument();
  });

  it('renders only server-approved share-card fields and a no-details 410 state', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ card: { displayNameMode: 'anonymous', planDuration: 30, achievementCode: 'first_checkin' }, expiresAt: '2026-08-01T00:00:00Z' }));
    const { unmount } = render(<GrowthShare token="valid-token-12345678901234567890123456789012" />);
    expect(await screen.findByText('first checkin')).toBeInTheDocument();
    expect(screen.getByText(/30-day plan/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A career progress card shared by its owner.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to AI Career Test' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('My private reflection')).not.toBeInTheDocument();
    unmount();
    fetchMock.mockImplementationOnce(() => response({ error: { code: 'SHARE_REVOKED', message: 'This share link is no longer available.' } }, 410));
    render(<GrowthShare token="revoked-token-123456789012345678901234567890" />);
    expect(await screen.findByText('This shared card is no longer available.')).toBeInTheDocument();
    expect(screen.getByText('The link may have expired or been revoked by its owner. No private information is shown.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to AI Career Test' })).toHaveAttribute('href', '/');
  });
});
