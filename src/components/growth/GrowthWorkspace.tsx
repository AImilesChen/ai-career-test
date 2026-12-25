'use client';

import { ResumeAfterActivation } from '../journey/ResumeAfterActivation';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CoachValuePlan } from '@/lib/coach-value-plan';

type ApiError = Error & { status?: number; code?: string };
type CareerChoice = { id: string; label: string };
type PlanSummary = { id: string; targetCareerId: string; targetCareerLabel?: string; durationDays: number; cadence: string; timezone: string; status: string; planVersion: number; startLocalDate?: string; expiresLocalDate?: string };
type PlanItem = { id: string; sequence?: number; title: string; phase: string; status: 'not_started' | 'in_progress' | 'done' | 'skipped'; dueLocalDate: string; rationaleCode?: string };
type Achievement = { badgeCode: string; earnedAt: string };
type CheckinRecord = { id: string; itemId: string; localDate: string; status: PlanItem['status']; obstacleCode: string | null; privateNote: string; occurredAt: string };
type Review = { id: string; weekIndex: number; weekStart: string; completedActions: string; obstacleTags: string[]; privateReflection: string; nextActionId: string; version: number };
type LibraryItem = { id: string; slug?: string; version?: number; title: string; type: string; summary: string; sourceUrl?: string | null; sourceName?: string | null; sourceRights?: string; reviewedAt?: string; nextReviewAt?: string; intent?: string | null; structure?: string | null; example?: string | null; evidencePrompts?: string[]; pitfalls?: string[]; followups?: string[]; careerTags?: string[]; skillTags?: string[]; saved: boolean; completed: boolean };
type LibraryPersonalization = { careerDirectionId: string; careerDirectionLabel: string; matchType: 'career' | 'all-careers'; recommendedItemIds: string[] };
type RecentPractice = { id: string; catalogItemId: string; title: string; status: string; updatedAt: string };
type ShareCard = { displayNameMode: 'anonymous'; planDuration: 30 | 90; achievementCode?: string; completionBand?: string };

const SAFE_CATALOG_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function interviewGuideHref(slug?: string): string {
  return slug && SAFE_CATALOG_SLUG.test(slug) ? `/interview-prep/${slug}` : '/interview-prep';
}
type OwnerShare = { id: string; planId: string; channel: string; createdAt: string; expiresAt: string; revokedAt: string | null; snapshot: ShareCard };
type JourneyActionLink = { id: string; sourceId: string; growthPlanId: string; growthActionId: string; label: string; actionTitle: string };

const newIdempotencyKey = () => globalThis.crypto?.randomUUID?.() || `growth-${Date.now()}-${Math.random().toString(16).slice(2)}`;
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...init, headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } });
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string; code?: string } };
  if (!response.ok) {
    const error = Object.assign(new Error(payload.error?.message || 'Career Growth request failed.'), { status: response.status, code: payload.error?.code }) as ApiError;
    throw error;
  }
  return payload as T;
}

function addDateDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function GrowthErrorState({ error }: { error: ApiError }) {
  if (error.code === 'AUTH_REQUIRED') {
    return <section className="growth-state-card" role="alert">
      <span className="growth-eyebrow">Private workspace</span>
      <h1>Sign in to use Career Growth.</h1>
      <p>Your plans, check-ins, reviews, and shared progress links stay tied to your verified account.</p>
      <div className="growth-form-actions"><Link className="btn btn-primary" href="/v1/auth/google/start?return_to=%2Fgrowth">Sign in with Google</Link><Link className="btn btn-secondary" href="/test">Take the free assessment</Link></div>
    </section>;
  }
  if (error.code === 'GROWTH_ENTITLEMENT_INACTIVE') {
    return <section className="growth-state-card" role="alert">
      <span className="growth-eyebrow">Career Growth preview</span>
      <h1>Career Growth is ready when you are.</h1>
      <p>Turn an assessment direction into a private 30-day or 90-day action plan, record check-ins, review each week, and share only the progress fields you approve.</p>
      <ul><li>Assessment-backed career directions only</li><li>Private check-ins, weekly reviews, and milestones</li><li>Revocable progress cards with no private notes</li></ul>
      <div className="growth-form-actions"><Link className="btn btn-primary" href="/pricing">Review one-time access</Link><Link className="btn btn-secondary" href="/test">Take the free assessment</Link></div>
    </section>;
  }
  const unavailable = error.code === 'GROWTH_NOT_AVAILABLE';
  return <section className="growth-state-card" role="alert">
    <span className="growth-eyebrow">Private workspace</span>
    <h1>{unavailable ? 'Career Growth is temporarily unavailable.' : 'Career Growth could not be loaded.'}</h1>
    <p>{unavailable ? 'Return to your workspace and try again later.' : error.message}</p>
    <Link className="btn btn-primary" href="/workspace">Return to my workspace</Link>
  </section>;
}

function GrowthLoading() { return <div className="growth-loading" role="status">Loading your private workspace…</div>; }

function trapDialogFocus(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return;
  const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

export function GrowthHome() {
  type PlanDashboard = {
    plan: PlanSummary;
    items: PlanItem[];
    currentLocalDate: string;
    checkins: CheckinRecord[];
    reviews: Review[];
    metrics: { completedItems?: number; eligibleItems?: number; activeDays?: number; eligibleMomentumDays?: number } | null;
  };
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [activeDashboard, setActiveDashboard] = useState<PlanDashboard | null>(null);
  const [dashboardUnavailable, setDashboardUnavailable] = useState(false);
  const [careers, setCareers] = useState<CareerChoice[]>([]);
  const [allowance, setAllowance] = useState<30 | 90>(30);
  const [error, setError] = useState<ApiError | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [career, setCareer] = useState('');
  const [duration, setDuration] = useState<30 | 90>(30);
  const [cadence, setCadence] = useState('balanced');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<PlanSummary | null>(null);
  const [confirmCreate, setConfirmCreate] = useState(false);

  useEffect(() => {
    api<{ plans: PlanSummary[]; eligibleCareers: CareerChoice[]; allowanceDays: 30 | 90 }>('/v1/growth/plans')
      .then((value) => { setPlans(value.plans); setCareers(value.eligibleCareers); setCareer(value.eligibleCareers[0]?.id || ''); setAllowance(value.allowanceDays); })
      .catch(setError);
  }, []);

  const activePlan = plans?.find((plan) => plan.status === 'active') || null;
  const activePlanId = activePlan?.id || null;
  useEffect(() => {
    setActiveDashboard(null);
    if (!activePlanId) { setDashboardUnavailable(false); return; }
    let current = true;
    setDashboardUnavailable(false);
    api<PlanDashboard>(`/v1/growth/plans/${activePlanId}`)
      .then((value) => { if (current) setActiveDashboard(value); })
      .catch(() => { if (current) setDashboardUnavailable(true); });
    return () => { current = false; };
  }, [activePlanId]);

  function requestCreatePlan(event: React.FormEvent) {
    event.preventDefault();
    if (!confirmed || !career) return;
    setConfirmCreate(true);
  }

  async function createPlan() {
    setSaving(true); setError(null);
    try {
      const result = await api<{ plan: PlanSummary }>('/v1/growth/plans', { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ targetCareerId: career, durationDays: duration, cadence, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }) });
      setCreated(result.plan); setPlans((current) => [result.plan, ...(current || [])]); setChoosing(false); setConfirmed(false); setConfirmCreate(false);
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }

  if (error && !plans) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!plans) return <main id="main" className="growth-shell"><GrowthLoading /></main>;

  const dashboardItems = activeDashboard?.items || [];
  const completedItems = dashboardItems.filter((item) => item.status === 'done').length;
  const inProgressItems = dashboardItems.filter((item) => item.status === 'in_progress').length;
  const nextItem = dashboardItems.find((item) => !['done', 'skipped'].includes(item.status));
  const latestCheckin = activeDashboard?.checkins[0];
  const planHref = activePlan ? `/growth/plans/${activePlan.id}` : '';
  const earlierPlans = plans.filter((plan) => plan.id !== activePlan?.id);

  return <main id="main" className="growth-shell">
    <section className="growth-hero growth-home-hero">
      <div><span className="growth-eyebrow">Career Growth</span><h1>Turn one direction into a practical next step.</h1><p>Build a private 30-day or 90-day plan, take action, and review what you learn. Your original report stays unchanged.</p></div>
      <div className="growth-hero-actions">{activePlan ? <Link className="btn btn-primary" href={planHref}>Continue active plan</Link> : <button className="btn btn-primary" disabled={!careers.length} onClick={() => setChoosing(true)}>Choose a direction</button>}<Link className="btn btn-secondary" href="/workspace">Return to my report</Link></div>
    </section>
    {(created || activePlan) && <ResumeAfterActivation/>}
    {created && <section className="growth-success" role="status"><strong>Your private plan is ready to review.</strong><Link href={`/growth/plans/${created.id}`}>Open my plan</Link></section>}
    {choosing && !activePlan && <section className="growth-panel"><h2>Review your plan before you create it.</h2><form className="growth-form" onSubmit={requestCreatePlan}>
      <label>Career direction<select value={career} onChange={(event) => { setCareer(event.target.value); setConfirmed(false); }}>{careers.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></label>
      <fieldset><legend>Choose a plan length</legend><label><input aria-label="30-day plan" type="radio" name="duration" checked={duration === 30} onChange={() => { setDuration(30); setConfirmed(false); }} /> 30-day plan</label>{allowance === 90 && <label><input aria-label="90-day plan" type="radio" name="duration" checked={duration === 90} onChange={() => { setDuration(90); setConfirmed(false); }} /> 90-day plan</label>}</fieldset>
      <label>Cadence<select value={cadence} onChange={(event) => { setCadence(event.target.value); setConfirmed(false); }}><option value="balanced">Balanced</option><option value="focused">Focused</option></select></label>
      <p className="growth-helper">Available directions come from your frozen assessment result. Creating a plan does not change that report.</p>
      <label className="growth-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this direction, duration, and cadence.</label>
      <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || !confirmed || !career}>{saving ? 'Creating…' : 'Create my plan'}</button><button type="button" className="btn btn-secondary" onClick={() => { setChoosing(false); setConfirmed(false); }}>Cancel</button></div>
    </form></section>}

    {activePlan ? <>
      <section className="growth-current-plan" role="region" aria-label="Current active plan">
        <div className="growth-current-plan-intro"><span className="growth-status growth-status-active">Active plan</span><span className="growth-eyebrow">{activePlan.durationDays}-day {activePlan.cadence} plan</span><h2>{activePlan.targetCareerLabel || activePlan.targetCareerId.replaceAll('-', ' ')}</h2>{activeDashboard ? <p>{completedItems} of {dashboardItems.length} actions completed</p> : <p>{dashboardUnavailable ? 'Open your plan to view the latest progress.' : 'Loading your latest progress…'}</p>}<Link className="btn btn-secondary" href={planHref}>Continue plan</Link></div>
        <div className="growth-current-plan-detail"><span className="growth-eyebrow">Next up</span>{nextItem ? <><h3>{nextItem.title}</h3><p><strong>{nextItem.phase.replaceAll('_', ' ')} phase</strong> · Continue this action or add today’s private check-in.</p></> : activeDashboard ? <><h3>No active action right now</h3><p>Open your plan to review completed actions or choose the next step.</p></> : <><h3>Latest plan details</h3><p>{dashboardUnavailable ? 'Your plan is still available even though its summary could not be loaded.' : 'Loading the next action…'}</p></>}<Link className="growth-text-link" href={`${planHref}#today-check-in`}>Open next action <span aria-hidden="true">→</span></Link></div>
        <div className="growth-current-plan-detail"><span className="growth-eyebrow">Recent progress</span>{latestCheckin ? <><h3>Latest check-in · {latestCheckin.localDate}</h3><p>{dashboardItems.find((item) => item.id === latestCheckin.itemId)?.title || 'Plan action'} · {latestCheckin.status.replaceAll('_', ' ')}</p></> : activeDashboard ? <><h3>No progress recorded yet</h3><p>Add your first private check-in when you are ready.</p></> : <><h3>Private activity</h3><p>Your latest check-in will appear here.</p></>}<Link className="growth-text-link" href={`${planHref}#today-check-in`}>Record progress <span aria-hidden="true">→</span></Link></div>
      </section>

      <section className="growth-quick-grid" aria-label="Career Growth quick actions">
        <article><span className="growth-eyebrow">Today’s check-in</span><h2>Record today’s progress</h2><p>Note what you did, learned, or found difficult without turning the note into a new action.</p><Link className="growth-text-link" href={`${planHref}#today-check-in`}>Add today’s check-in <span aria-hidden="true">→</span></Link></article>
        <article><span className="growth-eyebrow">Manage actions</span><h2>Choose a practical next step</h2><p>Continue an active action or review the actions already included in your private plan.</p><Link className="growth-text-link" href={`${planHref}#today-check-in`}>View plan actions <span aria-hidden="true">→</span></Link></article>
        <article><span className="growth-eyebrow">Review progress</span><h2>Learn from the week</h2><p>Review what you completed, what got in the way, and one action to carry forward.</p><Link className="growth-text-link" href={`${planHref}#weekly-review`}>Start a review <span aria-hidden="true">→</span></Link></article>
      </section>

      {activeDashboard && <section className="growth-snapshot" role="region" aria-label="Your growth snapshot"><div><span className="growth-eyebrow">Your growth snapshot</span><h2>Private activity at a glance</h2></div><dl><div><dt>Actions completed</dt><dd>{completedItems}</dd></div><div><dt>In progress</dt><dd>{inProgressItems}</dd></div><div><dt>Recent check-ins</dt><dd>{activeDashboard.checkins.length}</dd></div><div><dt>{activeDashboard.reviews.length === 1 ? 'Review' : 'Reviews'}</dt><dd>{activeDashboard.reviews.length}</dd></div></dl></section>}
    </> : <section className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">My plans</span><h2>Your private action plans</h2><p>Choose a direction from your frozen Assessment result to create your first private plan.</p></div></div>{earlierPlans.length ? <div className="growth-card-grid">{earlierPlans.map((plan) => <article className="growth-card" key={plan.id}><span className={`growth-status growth-status-${plan.status}`}>{plan.status.replaceAll('_', ' ')}</span><h3>{plan.targetCareerLabel || plan.targetCareerId.replaceAll('-', ' ')}</h3><p>{plan.durationDays}-day plan · {plan.cadence}</p><Link className="growth-text-link" href={`/growth/plans/${plan.id}`}>Open plan <span aria-hidden="true">→</span></Link></article>)}</div> : <p>No plan has been created yet. Start from a career direction included in your Assessment result.</p>}</section>}

    {activePlan && earlierPlans.length > 0 && <section className="growth-panel growth-earlier-plans"><div className="growth-section-heading"><div><span className="growth-eyebrow">Earlier plans</span><h2>Review your other private plans</h2></div></div><div className="growth-card-grid">{earlierPlans.map((plan) => <article className="growth-card" key={plan.id}><span className={`growth-status growth-status-${plan.status}`}>{plan.status.replaceAll('_', ' ')}</span><h3>{plan.targetCareerLabel || plan.targetCareerId.replaceAll('-', ' ')}</h3><p>{plan.durationDays}-day plan · {plan.cadence}</p><Link className="growth-text-link" href={`/growth/plans/${plan.id}`}>Open plan <span aria-hidden="true">→</span></Link></article>)}</div></section>}

    <section className="growth-resources" aria-labelledby="growth-resources-title"><div className="growth-section-heading"><div><span className="growth-eyebrow">Career resources</span><h2 id="growth-resources-title">Keep building around your direction</h2><p>Use reviewed resources alongside your private plan.</p></div></div><div className="growth-resource-grid"><article><h3>Explore career paths</h3><p>Understand responsibilities, skills, and entry routes through reviewed career guides.</p><Link className="growth-text-link" href="/growth/library">Open Career Library <span aria-hidden="true">→</span></Link></article><article><h3>Prepare for interviews</h3><p>Explore reviewed interview guidance and continue private practice.</p><Link className="growth-text-link" href="/growth/interview-library">Open Interview Library <span aria-hidden="true">→</span></Link></article></div></section>

    {activePlan && <section className="growth-direction-footer"><div><span className="growth-eyebrow">Considering a different direction?</span><h2>Review your report before deciding what to explore next.</h2><p>Your original report stays unchanged while you work through this plan.</p></div><Link className="btn btn-secondary" href="/workspace">Review my report</Link></section>}

    {confirmCreate && <div className="growth-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setConfirmCreate(false); }}><section className="growth-dialog" role="dialog" aria-modal="true" aria-labelledby="growth-create-title" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setConfirmCreate(false); trapDialogFocus(event); }}><button autoFocus className="growth-dialog-close" aria-label="Close plan confirmation" disabled={saving} onClick={() => setConfirmCreate(false)}>×</button><span className="growth-eyebrow">Private plan</span><h2 id="growth-create-title">Create this private plan?</h2><p>The plan will be visible only in your account. It does not change your assessment, report, or career match.</p><div className="growth-form-actions"><button className="btn btn-primary" disabled={saving} onClick={() => void createPlan()}>{saving ? 'Creating your private plan…' : 'Create plan'}</button><button className="btn btn-secondary" disabled={saving} onClick={() => setConfirmCreate(false)}>Cancel</button></div></section></div>}
  </main>;
}

export function GrowthPlan({ planId }: { planId: string }) {
  type PlanData = { plan: PlanSummary; items: PlanItem[]; coachValuePlan?: CoachValuePlan; currentLocalDate: string; checkins: CheckinRecord[]; reviews: Review[]; achievements: Achievement[]; shares?: OwnerShare[]; metrics: { actionProgress: number; momentum: number; completedItems?: number; eligibleItems?: number; activeDays?: number; eligibleMomentumDays?: number } | null };
  const [data, setData] = useState<PlanData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [dialogItem, setDialogItem] = useState<PlanItem | null>(null);
  const [checkin, setCheckin] = useState({ status: 'in_progress', obstacleCode: '', privateNote: '' });
  const [completeAction, setCompleteAction] = useState(false);
  const [checkinSaved, setCheckinSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState({ completedActions: '', obstacleTags: [] as string[], privateReflection: '', nextActionId: '', confirmed: false });
  const [sharePreview, setSharePreview] = useState(false);
  const [shareConfirmed, setShareConfirmed] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shares, setShares] = useState<OwnerShare[]>([]);
  const [journeyLinks, setJourneyLinks] = useState<JourneyActionLink[]>([]);
  const [linksVisible, setLinksVisible] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRange, setHistoryRange] = useState<'7' | '30' | 'all'>('7');
  const [historyAction, setHistoryAction] = useState('all');
  const [historyStatus, setHistoryStatus] = useState('all');
  const [historyVisible, setHistoryVisible] = useState(7);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const value = await api<PlanData>(`/v1/growth/plans/${planId}`);
      setData(value);
      setShares(value.shares || []);
      setReview((current) => ({ ...current, nextActionId: current.nextActionId || value.items.find((item) => !['done', 'skipped'].includes(item.status))?.id || value.items[0]?.id || '' }));
      return true;
    } catch (caught) {
      setError(caught as ApiError);
      return false;
    }
  }, [planId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api<{ links: JourneyActionLink[] }>('/v1/journey-task-links').then((value) => setJourneyLinks(value.links.filter((link) => link.growthPlanId === planId))).catch(() => undefined); }, [planId]);
  const loadShares = useCallback(() => api<{ shares: OwnerShare[] }>('/v1/growth/shares').then((value) => setShares(value.shares.filter((share) => share.planId === planId))).catch(setError), [planId]);
  const closeDialog = useCallback(() => { setDialogItem(null); requestAnimationFrame(() => triggerRef.current?.focus()); }, []);
  useEffect(() => { if (!dialogItem) return; const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDialog(); }; document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey); }, [dialogItem, closeDialog]);

  async function changePlan(status: 'active' | 'paused' | 'completed') {
    if (!data) return; setSaving(true); setError(null);
    try { await api<{ plan: PlanSummary }>(`/v1/growth/plans/${planId}`, { method: 'PATCH', headers: { 'If-Match': String(data.plan.planVersion), 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ status }) }); await load(); } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function saveCheckin() {
    if (!dialogItem) return;
    if (completeAction && !window.confirm('Complete this action? It will leave future daily check-ins, but you can reopen it later.')) return;
    setSaving(true); setError(null); setCheckinSaved('');
    const savedTitle = dialogItem.title;
    try {
      await api(`/v1/growth/plans/${planId}/items/${dialogItem.id}/checkins`, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ status: completeAction ? 'done' : checkin.status === 'blocked' ? 'in_progress' : checkin.status, obstacleCode: checkin.obstacleCode || null, privateNote: checkin.privateNote }) });
      const refreshed = await load();
      setCheckinSaved(refreshed ? `Saved for today: ${savedTitle}.` : `Saved for today: ${savedTitle}. Refresh to reload today’s records.`);
      closeDialog();
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function reopenAction(item: PlanItem) {
    if (!window.confirm(`Reopen “${item.title}”? Previous check-ins will remain in your history.`)) return;
    setSaving(true); setError(null);
    try {
      await api(`/v1/growth/plans/${planId}/items/${item.id}/reopen`, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ confirmed: true }) });
      await load();
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function saveReview(event: React.FormEvent) {
    event.preventDefault();
    if (!data || !review.confirmed || !review.nextActionId) return;
    setSaving(true); setError(null);
    const weekStart = addDateDays(data.plan.startLocalDate || new Date().toISOString().slice(0, 10), data.reviews.length * 7);
    try {
      await api(`/v1/growth/plans/${planId}/reviews`, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ weekStart, ...review }) });
      setReviewOpen(false); setReview({ completedActions: '', obstacleTags: [], privateReflection: '', nextActionId: data.items.find((item) => !['done', 'skipped'].includes(item.status))?.id || data.items[0]?.id || '', confirmed: false }); await load();
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function createShare() {
    if (!shareConfirmed || !data?.achievements.length) return;
    const achievement = data.plan.status === 'completed'
      ? data.achievements.find((item) => item.badgeCode === `plan_${data.plan.durationDays}_complete`)
      : data.achievements[0];
    if (!achievement) return;
    setSaving(true); setError(null);
    try {
      const result = await api<{ share: { url: string } }>('/v1/growth/shares', { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ planId, fields: ['planDuration', 'achievementCode'], achievementCode: achievement.badgeCode, channel: 'link', confirmed: true, previewConfirmationVersion: 'growth-share-preview-v1' }) });
      setShareUrl(`${window.location.origin}${result.share.url}`); setSharePreview(false); setShareConfirmed(false); await loadShares();
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function revokeShare(shareId: string) {
    setSaving(true); setError(null);
    try { await api(`/v1/growth/shares/${shareId}`, { method: 'DELETE', headers: { 'Idempotency-Key': newIdempotencyKey() } }); await loadShares(); }
    catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }

  if (error && !data) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!data) return <main id="main" className="growth-shell"><GrowthLoading /></main>;
  const { plan, items, metrics, achievements, reviews, checkins = [], currentLocalDate } = data;
  const coachTasks = data.coachValuePlan?.weeks.flatMap((week) => week.tasks) || [];
  const openItems = items.filter((item) => !['done', 'skipped'].includes(item.status));
  const closedItems = items.filter((item) => ['done', 'skipped'].includes(item.status));
  const completedItemCount = items.filter((item) => item.status === 'done').length;
  const nextItem = openItems[0];
  const itemById = new Map(items.map((item) => [item.id, item]));
  const todayCheckins = checkins.filter((item) => item.localDate === currentLocalDate);
  const historyCheckins = checkins.filter((item) => item.localDate !== currentLocalDate);
  const historyDayCount = new Set(historyCheckins.map((item) => item.localDate)).size;
  const latestHistoryDate = historyCheckins[0]?.localDate;
  const historyThreshold = historyRange === 'all' ? '' : addDateDays(currentLocalDate, 1 - Number(historyRange));
  const filteredHistory = historyCheckins.filter((record) =>
    (!historyThreshold || record.localDate >= historyThreshold)
    && (historyAction === 'all' || record.itemId === historyAction)
    && (historyStatus === 'all' || record.status === historyStatus));
  const visibleHistory = filteredHistory.slice(0, historyVisible);
  const completedToday = todayCheckins.some((item) => item.status === 'done');
  const checkinRefreshNeeded = checkinSaved.includes('Refresh');
  const shareAchievement = plan.status === 'completed' ? achievements.find((item) => item.badgeCode === `plan_${plan.durationDays}_complete`) : achievements[0];
  function openCheckin(item: PlanItem, trigger: HTMLButtonElement, existing?: CheckinRecord) {
    triggerRef.current = trigger;
    setCheckinSaved('');
    setDialogItem(item);
    setCompleteAction(false);
    setCheckin({ status: existing && existing.status === 'in_progress' && existing.obstacleCode ? 'blocked' : existing && !['done', 'skipped'].includes(existing.status) ? existing.status : 'in_progress', obstacleCode: existing?.obstacleCode || '', privateNote: existing?.privateNote || '' });
  }
  return <main id="main" className="growth-shell">
    <section className="growth-plan-header"><div><Link className="growth-back" href="/growth">← Career Growth</Link><span className="growth-eyebrow">{plan.durationDays}-day private plan</span><h1>{plan.targetCareerLabel || plan.targetCareerId.replaceAll('-', ' ')}</h1><p>{plan.startLocalDate} – {plan.expiresLocalDate}</p></div><div className="growth-hero-actions">{plan.status === 'draft' && <button className="btn btn-primary" disabled={saving} onClick={() => changePlan('active')}>Activate plan</button>}{plan.status === 'active' && <button className="btn btn-secondary" disabled={saving} onClick={() => changePlan('paused')}>Pause plan</button>}{plan.status === 'paused' && <button className="btn btn-primary" disabled={saving} onClick={() => changePlan('active')}>Resume plan</button>}{['active', 'paused'].includes(plan.status) && items.length > 0 && items.every((item) => item.status === 'done') && <button className="btn btn-primary" disabled={saving} onClick={() => { if (window.confirm('Complete this plan? Completed plans become read-only.')) void changePlan('completed'); }}>Complete plan</button>}</div></section>
    {error && <div className="growth-inline-error" role="alert">{error.message}</div>}
    <section className="growth-metrics" aria-label="Private progress summary"><article><strong>{completedItemCount} of {items.length}</strong><span>actions completed</span></article><article><strong>{metrics?.activeDays ?? 0} of {metrics?.eligibleMomentumDays ?? 0}</strong><span>days checked in</span></article><p>Plan progress and recent check-in consistency are separate. They are private activity summaries, not credentials or forecasts.</p></section>
    {linksVisible && journeyLinks.length > 0 && <section className="growth-panel" aria-label="Linked private practices"><div className="growth-section-heading"><div><span className="growth-eyebrow">Private references</span><h2>Linked interview practices</h2><p>References only. Private answers and reflections are never shown here.</p></div><button className="btn btn-secondary" onClick={() => setLinksVisible(false)}>Dismiss</button></div><div className="growth-action-list">{journeyLinks.map((link) => <article className="growth-action" key={link.id}><div><strong>{link.label}</strong><p>{link.actionTitle}</p></div><Link className="growth-text-link" href={`/workspace/interview-practice/${link.sourceId}`}>Open private practice</Link></article>)}</div></section>}
    <section id="today-check-in" className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">Today’s check-in</span><h2>Choose what to work on today</h2><p>Pick any active action. A short update is enough; obstacle and note are optional.</p></div></div>
      <div className={`growth-today-state ${todayCheckins.length ? 'is-checked' : ''}`} role="status" aria-label="Today’s check-in status"><strong>{todayCheckins.length ? `Checked in today · ${todayCheckins.length} action${todayCheckins.length === 1 ? '' : 's'} updated` : 'Not checked in today'}</strong><span>{todayCheckins.length ? 'You can edit today’s update or check in another active action.' : 'Choose one active action and add a short update.'}</span></div>
      {checkinSaved && <div className="growth-success" role="status" aria-label="Check-in saved"><strong>{checkinSaved}</strong><span>{checkinRefreshNeeded ? ' The save succeeded, but the refreshed list is temporarily unavailable.' : completedToday ? ' You completed an action today. That is real progress.' : ' Your record is now visible below.'}</span></div>}
      <div className="growth-action-list" role="region" aria-label="Actions available today">{openItems.length ? openItems.map((item, index) => { const existing = todayCheckins.find((record) => record.itemId === item.id); const recommended = nextItem?.id === item.id; const coachTask = item.rationaleCode?.startsWith('coach_route_') ? coachTasks[(item.sequence || index + 1) - 1] : undefined; return <article className={`growth-action growth-action-checkin${recommended ? ' growth-action-recommended' : ''}`} key={item.id}><div>{recommended && <span className="growth-recommended-label">Recommended next action</span>}<span className="growth-phase">{item.phase}</span><h3>{item.title}</h3><p>Due {item.dueLocalDate}</p>{coachTask && <div className="growth-action-standard"><p><strong>Done when:</strong> {coachTask.doneWhen}</p><p><strong>If blocked:</strong> {coachTask.alternative}</p></div>}</div><div className="growth-action-controls"><span className={`growth-status growth-status-${item.status}`}>{item.status.replaceAll('_', ' ')}</span><button className={`btn ${recommended ? 'btn-primary' : 'btn-secondary'}`} disabled={plan.status !== 'active' || saving} aria-label={`Check in: ${item.title}`} onClick={(event) => openCheckin(item, event.currentTarget, existing)}>{existing ? 'Edit today' : recommended ? 'Check in this action' : 'Check in'}</button></div></article>; }) : <p>All actions are completed or skipped. Reopen an action below if more work is needed.</p>}</div>
    </section>
    {closedItems.length > 0 && <section className="growth-panel" role="region" aria-label="Completed actions"><div className="growth-section-heading"><div><span className="growth-eyebrow">Earlier action status</span><h2>Completed actions · {closedItems.length}</h2><p>These actions no longer appear in daily check-ins. Their private history remains available.</p></div></div><div className="growth-action-list">{closedItems.map((item) => { const record = checkins.find((entry) => entry.itemId === item.id && entry.status === item.status); const label = item.status === 'done' ? 'Completed' : 'Skipped'; return <article className="growth-action" key={item.id}><div><span className={`growth-status growth-status-${item.status}`}>{item.status.replaceAll('_', ' ')}</span><h3>{item.title}</h3><p>{record ? `${label} on ${record.localDate}` : `${label} earlier`}</p></div><div className="growth-action-controls"><button className="btn btn-secondary" aria-label={`View history: ${item.title}`} onClick={() => { setHistoryAction(item.id); setHistoryOpen(true); setHistoryVisible(7); }}>View history</button><button className="btn btn-secondary" aria-label={`Reopen action: ${item.title}`} disabled={plan.status !== 'active' || saving} onClick={() => void reopenAction(item)}>Reopen action</button></div></article>; })}</div></section>}
    <section className="growth-panel growth-today-summary" role="region" aria-label="Today’s records"><div className="growth-section-heading"><div><span className="growth-eyebrow">Saved today</span><h2>Today’s records</h2></div></div>{todayCheckins.length ? <div className="growth-record-list">{todayCheckins.map((record) => { const item = itemById.get(record.itemId); return <article key={record.id}><div><strong>{item?.title || 'Plan action'}</strong>{record.privateNote && <p>{record.privateNote}</p>}{record.obstacleCode && <p className="muted">Obstacle: {record.obstacleCode}</p>}</div><div className="growth-record-actions"><span className={`growth-status growth-status-${record.status}`}>{record.status.replaceAll('_', ' ')}</span>{item && !['done', 'skipped'].includes(item.status) && <button className="btn btn-secondary" aria-label={`Edit: ${item.title}`} disabled={plan.status !== 'active' || saving} onClick={(event) => openCheckin(item, event.currentTarget, record)}>Edit</button>}</div></article>; })}</div> : <p>No check-in saved today yet. Choose any action above when you are ready.</p>}</section>
    <section className="growth-panel growth-history" role="region" aria-label="Check-in history"><div className="growth-section-heading"><div><span className="growth-eyebrow">Private history</span><h2>Review earlier check-ins when you need them</h2><p>{historyCheckins.length ? `${historyCheckins.length} records across ${historyDayCount} days${latestHistoryDate ? ` · latest ${latestHistoryDate}` : ''}.` : 'Your earlier check-ins will appear here after the first day.'}</p></div>{historyCheckins.length > 0 && <button className="btn btn-secondary" aria-expanded={historyOpen} onClick={() => { setHistoryOpen((open) => !open); setHistoryVisible(7); }}>{historyOpen ? 'Collapse history' : 'View history'}</button>}</div>
      {historyOpen && <><div className="growth-history-filters" aria-label="History filters"><label>Time range<select aria-label="History time range" value={historyRange} onChange={(event) => { setHistoryRange(event.target.value as '7' | '30' | 'all'); setHistoryVisible(7); }}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="all">All history</option></select></label><label>Action<select aria-label="History action" value={historyAction} onChange={(event) => { setHistoryAction(event.target.value); setHistoryVisible(7); }}><option value="all">All actions</option>{items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>Status<select aria-label="History status" value={historyStatus} onChange={(event) => { setHistoryStatus(event.target.value); setHistoryVisible(7); }}><option value="all">All statuses</option><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="done">Completed</option><option value="skipped">Skipped</option></select></label></div>{visibleHistory.length ? <div className="growth-record-list">{visibleHistory.map((record) => <article key={record.id}><div><strong>{itemById.get(record.itemId)?.title || 'Plan action'}</strong><small>{record.localDate}</small></div><span className={`growth-status growth-status-${record.status}`}>{record.status.replaceAll('_', ' ')}</span>{record.privateNote && <p>{record.privateNote}</p>}{record.obstacleCode && <p className="muted">Obstacle: {record.obstacleCode}</p>}</article>)}</div> : <p>No check-ins match these filters.</p>}{visibleHistory.length < filteredHistory.length && <button className="btn btn-secondary growth-history-more" onClick={() => setHistoryVisible((count) => count + 10)}>Load more history</button>}</>}
    </section>
    <section id="weekly-review" className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">Weekly review</span><h2>Review the week without judging it.</h2><p>Notice what you completed, what got in the way, and one action to carry forward.</p></div><button className="btn btn-secondary" disabled={plan.status !== 'active' || !items.length} onClick={() => setReviewOpen(true)}>Start review</button></div>
      {reviews.map((item) => <article className="growth-review" key={item.id}><strong>Week {item.weekIndex}</strong><p>{item.completedActions}</p></article>)}
      {reviewOpen && <form className="growth-review-form" onSubmit={saveReview}>
        <label>What did you complete this week?<textarea maxLength={500} required value={review.completedActions} onChange={(event) => setReview({ ...review, completedActions: event.target.value, confirmed: false })} /></label>
        <fieldset><legend>What got in the way? (optional)</legend>{[['time', 'Time'], ['clarity', 'Clarity'], ['materials', 'Materials'], ['confidence', 'Confidence'], ['other', 'Other']].map(([value, label]) => <label key={value}><input type="checkbox" checked={review.obstacleTags.includes(value)} onChange={(event) => setReview({ ...review, obstacleTags: event.target.checked ? [...review.obstacleTags, value] : review.obstacleTags.filter((tag) => tag !== value), confirmed: false })} /> {label}</label>)}</fieldset>
        <label>What do you want to remember from this week? (optional)<textarea maxLength={500} value={review.privateReflection} onChange={(event) => setReview({ ...review, privateReflection: event.target.value, confirmed: false })} /></label>
        <label>One focus action for next week<select required value={review.nextActionId} onChange={(event) => setReview({ ...review, nextActionId: event.target.value, confirmed: false })}>{items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="growth-confirm"><input type="checkbox" checked={review.confirmed} onChange={(event) => setReview({ ...review, confirmed: event.target.checked })} /> I reviewed this private weekly record.</label>
        <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || !review.confirmed}>Save weekly review</button><button type="button" className="btn btn-secondary" onClick={() => setReviewOpen(false)}>Cancel</button></div>
      </form>}
    </section>
    <section className="growth-panel"><span className="growth-eyebrow">Private achievements</span><h2>Private milestones</h2><p>Milestones reflect activity in this workspace only. They are not credentials, rankings, or proof of readiness.</p>{achievements.length ? <div className="growth-achievement-row">{achievements.map((achievement) => <span className="growth-badge" key={achievement.badgeCode}>{achievement.badgeCode.replaceAll('_', ' ')}</span>)}</div> : <p>Milestones appear as you record activity in your plan.</p>}
      <button className="btn btn-secondary" disabled={!shareAchievement || saving} onClick={() => { setShareConfirmed(false); setSharePreview(true); }}>Choose card fields</button>
      {sharePreview && shareAchievement && <section className="growth-share-preview" aria-label="Share preview"><h3>Review this share card before creating a link.</h3><p>Anyone with the link can view only the fields shown in this preview. Your private plan, reviews, notes, assessment, report, and account information are not included.</p><ul><li>Anonymous label</li><li>{plan.durationDays}-day plan</li><li>{shareAchievement.badgeCode.replaceAll('_', ' ')}</li></ul><label className="growth-confirm"><input type="checkbox" checked={shareConfirmed} onChange={(event) => setShareConfirmed(event.target.checked)} /> I understand that the selected card fields will be visible to anyone who has this link.</label><div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || !shareConfirmed} onClick={createShare}>Create share link</button><button className="btn btn-secondary" onClick={() => { setShareConfirmed(false); setSharePreview(false); }}>Cancel</button></div></section>}
      {shareUrl && <div className="growth-share-output" role="status"><label>Private share link<input readOnly value={shareUrl} /></label><p>This limited link expires in 30 days and can be revoked.</p></div>}
      {shares.length > 0 && <div className="growth-action-list" aria-label="Your share links">{shares.map((share) => <article className="growth-action" key={share.id}><div><strong>{share.snapshot.achievementCode?.replaceAll('_', ' ') || 'Progress card'}</strong><p>Created {share.createdAt.slice(0, 10)} · expires {share.expiresAt.slice(0, 10)}</p></div>{share.revokedAt ? <span className="growth-status">revoked</span> : <button className="btn btn-secondary" disabled={saving} onClick={() => { if (window.confirm('Revoke this share link? Anyone with the link will no longer be able to view the card.')) void revokeShare(share.id); }}>Revoke</button>}</article>)}</div>}
    </section>
    {dialogItem && <div className="growth-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}><section className="growth-dialog" role="dialog" aria-modal="true" aria-labelledby="growth-checkin-title" onKeyDown={trapDialogFocus}><button className="growth-dialog-close" aria-label="Close check-in" onClick={closeDialog}>×</button><span className="growth-eyebrow">Private record</span><h2 id="growth-checkin-title">Record today’s check-in</h2><p>One check-in is saved for each action on each local date. Saving again updates that day’s check-in.</p><strong>{dialogItem.title}</strong>
      <label>Today’s progress<select aria-label="Action status" autoFocus value={checkin.status} onChange={(event) => setCheckin({ ...checkin, status: event.target.value })}><option value="in_progress">Made progress</option><option value="blocked">Blocked</option><option value="not_started">No progress today</option></select></label>
      <label className="growth-confirm growth-complete-action"><input type="checkbox" checked={completeAction} onChange={(event) => setCompleteAction(event.target.checked)} /><span>This action is fully complete</span></label>
      {completeAction && <p className="growth-helper">Completing this action removes it from future daily check-ins. You can reopen it later without losing history.</p>}
      <label>What got in the way? (optional)<select autoFocus={['done', 'skipped'].includes(dialogItem.status)} value={checkin.obstacleCode} onChange={(event) => setCheckin({ ...checkin, obstacleCode: event.target.value })}><option value="">No obstacle selected</option><option value="time">Time</option><option value="clarity">Clarity</option><option value="materials">Materials</option><option value="confidence">Confidence</option><option value="other">Other</option></select></label>
      <label>Private note (optional)<textarea maxLength={280} value={checkin.privateNote} onChange={(event) => setCheckin({ ...checkin, privateNote: event.target.value })} /></label>
      {checkin.status === 'blocked' && !checkin.obstacleCode && <p className="growth-helper">Choose what got in the way before saving a blocked update.</p>}
      <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || (checkin.status === 'blocked' && !checkin.obstacleCode)} onClick={saveCheckin}>Save check-in</button><button className="btn btn-secondary" onClick={closeDialog}>Cancel</button></div></section></div>}
  </main>;
}

export function GrowthLibrary({ kind }: { kind: 'career' | 'interview' }) {
  const endpoint = kind === 'career' ? '/v1/growth/library' : '/v1/growth/interview-library';
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [personalization, setPersonalization] = useState<LibraryPersonalization | null>(null);
  const [recentPractices, setRecentPractices] = useState<RecentPractice[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [filter, setFilter] = useState('All');
  useEffect(() => {
    api<{ items: LibraryItem[]; personalization?: LibraryPersonalization; recentPractices?: RecentPractice[] }>(endpoint)
      .then((value) => {
        setItems(value.items);
        setPersonalization(value.personalization || null);
        setRecentPractices(value.recentPractices || []);
      })
      .catch(setError);
  }, [endpoint]);
  const categories = useMemo(() => ['All', ...Array.from(new Set((items || []).map((item) => item.type)))], [items]);
  const visible = useMemo(() => (items || []).filter((item) => filter === 'All' || item.type === filter), [items, filter]);
  async function setState(item: LibraryItem, next: { saved: boolean; completed: boolean }) {
    try { await api(endpoint, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ itemId: item.id, ...next }) }); setItems((current) => current?.map((value) => value.id === item.id ? { ...value, ...next } : value) || []); } catch (caught) { setError(caught as ApiError); }
  }
  if (error && !items) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!items) return <main id="main" className="growth-shell"><GrowthLoading /></main>;
  const interview = kind === 'interview';
  const recommendedItems = personalization
    ? personalization.recommendedItemIds.map((id) => items.find((item) => item.id === id)).filter((item): item is LibraryItem => Boolean(item))
    : [];
  const completedCount = items.filter((item) => item.completed).length;
  return <main id="main" className="growth-shell"><section className="growth-library-hero"><Link className="growth-back" href="/growth">← Career Growth</Link><span className="growth-eyebrow">Platform curated</span><h1>{interview ? 'Interview Library' : 'Career Library'}</h1><p>{interview ? 'Browse reviewed interview preparation content for your selected direction.' : 'Browse approved career guides only. Library views, bookmarks, and private notes stay inside your account.'}</p></section>
    {interview && personalization && items.length > 0 && <section className="growth-retention-grid" aria-label="Private learning overview">
      <article className="growth-progress-card"><span className="growth-eyebrow">Learning progress</span><strong>{completedCount} of {items.length} completed</strong><p>Saved and completed guides stay private to your account.</p></article>
      <article className="growth-recommendations" role="region" aria-label="Recommended interview guides"><span className="growth-eyebrow">For your direction</span><h2>Recommended for {personalization.careerDirectionLabel}</h2>{personalization.matchType === 'all-careers' && <p>No exact direction match yet, so these reviewed all-careers guides are recommended.</p>}<div>{recommendedItems.map((item) => <a href={`#guide-${encodeURIComponent(item.id)}`} key={item.id}>{item.title}</a>)}</div></article>
      <article className="growth-recent-practice" role="region" aria-label="Recent private practice"><span className="growth-eyebrow">Recent practice</span><h2>{recentPractices.length ? 'Pick up where you left off' : 'Your recent practice will appear here'}</h2>{recentPractices.length ? <div>{recentPractices.map((practice, index) => <div key={practice.id}><span>{practice.title}</span><small>{practice.status.replaceAll('_', ' ')} · {practice.updatedAt.slice(0, 10)}</small>{index === 0 && <Link href={`/workspace/interview-practice/${encodeURIComponent(practice.id)}`}>Continue recent practice</Link>}</div>)}</div> : <Link href="/workspace/interview-practice/new">Start private practice</Link>}</article>
    </section>}
    {items.length > 0 && <nav className="growth-filter-row" aria-label="Library categories">{categories.map((category) => <button aria-pressed={filter === category} key={category} onClick={() => setFilter(category)}>{category.replaceAll('_', ' ')}</button>)}</nav>}
    {error && <div className="growth-inline-error" role="alert">{error.message}</div>}
    {visible.length ? <section className="growth-library-grid">{visible.map((item) => <article className="growth-library-card" id={`guide-${item.id}`} key={item.id}><div className="growth-card-meta"><span>{item.type.replaceAll('_', ' ')}</span>{item.reviewedAt && <span>Reviewed {item.reviewedAt.slice(0, 10)}</span>}</div><h2>{item.title}</h2><p>{item.summary}</p>{interview ? (item.skillTags?.length ? <div className="growth-skill-tags" aria-label="Skills covered">{item.skillTags.slice(0, 4).map((tag) => <span key={tag}>{tag}</span>)}</div> : null) : <><p className="growth-source">Source: {item.sourceUrl ? <a href={item.sourceUrl} rel="noreferrer" target="_blank">{item.sourceName || 'Reviewed source'}</a> : 'Platform content'}</p>{item.sourceRights && <p className="growth-helper">{item.sourceRights}</p>}</>}<div className="growth-card-actions">{interview && <Link className="btn btn-primary" href={interviewGuideHref(item.slug)}>View guide</Link>}<button className="btn btn-secondary" onClick={() => setState(item, { saved: !item.saved, completed: item.completed })}>{item.saved ? 'Saved privately' : 'Save privately'}</button><button className="btn btn-secondary" onClick={() => setState(item, { saved: item.saved, completed: !item.completed })}>{item.completed ? 'Completed privately' : 'Mark complete'}</button></div></article>)}</section> : <section className="growth-state-card"><h2>{interview ? 'No reviewed interview guides are available yet.' : 'No reviewed career guides are available yet.'}</h2><p>{interview ? 'We do not publish placeholder questions or sample answers. Reviewed guides will appear here after editorial and compliance approval.' : 'We do not publish placeholder career advice. Reviewed guides will appear here after editorial and compliance approval.'}</p></section>}
    {interview && <section className="growth-private-practice"><div><span className="growth-eyebrow">Private Practice</span><h2>Turn a reviewed guide into private practice.</h2><p>Your answer and reflection stay private. Private Interview Practice is included with Resume Direction Pack.</p></div><div className="growth-card-actions"><Link className="btn btn-primary" href="/workspace/interview-practice/new">Start private practice</Link><Link className="btn btn-secondary" href="/workspace/interview-practice">View my practices</Link><Link className="btn btn-secondary" href="/workspace/mock-interviews/new">Start text mock interview</Link></div></section>}
  </main>;
}

export function GrowthShare({ token }: { token: string }) {
  const [share, setShare] = useState<{ card: ShareCard; expiresAt: string } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => { api<{ card: ShareCard; expiresAt: string }>(`/v1/growth/shares/${encodeURIComponent(token)}`).then(setShare).catch(setError); }, [token]);
  if (!share && !error) return <main id="main" className="growth-share-page"><GrowthLoading /></main>;
  if (error) return <main id="main" className="growth-share-page"><section className="growth-share-expired"><span className="growth-eyebrow">Private progress card</span><h1>This shared card is no longer available.</h1><p>The link may have expired or been revoked by its owner. No private information is shown.</p><Link className="btn btn-primary" href="/">Go to AI Career Test</Link></section></main>;
  const card = share!.card;
  return <main id="main" className="growth-share-page"><article className="growth-public-card"><span className="growth-eyebrow">Shared progress card · Anonymous</span><h1>A career progress card shared by its owner.</h1><p>This card shows only the limited fields selected by the owner. It does not include private plan details, reflections, practice notes, assessment information, reports, payment information, or account information.</p><div className="growth-badge-mark" aria-hidden="true">✓</div><h2>{card.achievementCode?.replaceAll('_', ' ') || `${card.completionBand || 'started'} progress band`}</h2><p className="growth-share-stage">{card.planDuration}-day plan</p><p className="growth-share-safety">This link is not intended for search indexing. The owner can revoke it.</p><small>Link expires {share!.expiresAt.slice(0, 10)}</small><Link className="btn btn-primary" href="/">Go to AI Career Test</Link></article></main>;
}
