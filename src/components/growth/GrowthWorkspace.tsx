'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type ApiError = Error & { status?: number; code?: string };
type CareerChoice = { id: string; label: string };
type PlanSummary = { id: string; targetCareerId: string; targetCareerLabel?: string; durationDays: number; cadence: string; timezone: string; status: string; planVersion: number; startLocalDate?: string; expiresLocalDate?: string };
type PlanItem = { id: string; title: string; phase: string; status: 'not_started' | 'in_progress' | 'done' | 'skipped'; dueLocalDate: string; rationaleCode?: string };
type Achievement = { badgeCode: string; earnedAt: string };
type Review = { id: string; weekIndex: number; weekStart: string; completedActions: string; obstacleTags: string[]; privateReflection: string; nextActionId: string; version: number };
type LibraryItem = { id: string; title: string; type: string; summary: string; sourceUrl?: string | null; sourceName?: string | null; sourceRights?: string; reviewedAt?: string; nextReviewAt?: string; intent?: string | null; structure?: string | null; example?: string | null; pitfalls?: string[]; followups?: string[]; saved: boolean; completed: boolean };
type ShareCard = { displayNameMode: 'anonymous'; planDuration: 30 | 90; actionPhase?: string; achievementCode?: string; completionBand?: string };
type OwnerShare = { id: string; planId: string; channel: string; createdAt: string; expiresAt: string; revokedAt: string | null; snapshot: ShareCard };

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
  const unavailable = ['GROWTH_NOT_AVAILABLE', 'GROWTH_ENTITLEMENT_INACTIVE', 'AUTH_REQUIRED'].includes(error.code || '');
  return <section className="growth-state-card" role="alert">
    <span className="growth-eyebrow">Private workspace</span>
    <h1>{unavailable ? 'Career Growth Workspace is not available for this assessment.' : 'Career Growth could not be loaded.'}</h1>
    <p>{unavailable ? 'Return to your report to review the information currently available to your account.' : error.message}</p>
    <Link className="btn btn-primary" href="/workspace">Return to my report</Link>
  </section>;
}

function GrowthLoading() { return <div className="growth-loading" role="status">Loading your private workspace…</div>; }

export function GrowthHome() {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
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

  useEffect(() => {
    api<{ plans: PlanSummary[]; eligibleCareers: CareerChoice[]; allowanceDays: 30 | 90 }>('/v1/growth/plans')
      .then((value) => { setPlans(value.plans); setCareers(value.eligibleCareers); setCareer(value.eligibleCareers[0]?.id || ''); setAllowance(value.allowanceDays); })
      .catch(setError);
  }, []);

  async function createPlan(event: React.FormEvent) {
    event.preventDefault();
    if (!confirmed || !career) return;
    setSaving(true); setError(null);
    try {
      const result = await api<{ plan: PlanSummary }>('/v1/growth/plans', { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ targetCareerId: career, durationDays: duration, cadence, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }) });
      setCreated(result.plan); setPlans((current) => [result.plan, ...(current || [])]); setChoosing(false); setConfirmed(false);
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }

  if (error && !plans) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!plans) return <main id="main" className="growth-shell"><GrowthLoading /></main>;
  return <main id="main" className="growth-shell">
    <section className="growth-hero">
      <div><span className="growth-eyebrow">Career Growth</span><h1>Turn one direction into a practical next step.</h1><p>Build a private 30-day or 90-day plan, record progress, and review what you learn. Your original report stays unchanged.</p></div>
      <div className="growth-hero-actions"><button className="btn btn-primary" disabled={!careers.length} onClick={() => setChoosing(true)}>Choose a direction</button><Link className="btn btn-secondary" href="/workspace">Return to my report</Link></div>
    </section>
    <nav className="growth-section-links" aria-label="Career Growth resources"><Link href="/growth/library">Career Library</Link><Link href="/growth/interview-library">Interview Library</Link></nav>
    {created && <section className="growth-success" role="status"><strong>Your private plan is ready to review.</strong><Link href={`/growth/plans/${created.id}`}>Open my plan</Link></section>}
    {choosing && <section className="growth-panel"><h2>Review your plan before you create it.</h2><form className="growth-form" onSubmit={createPlan}>
      <label>Career direction<select value={career} onChange={(event) => { setCareer(event.target.value); setConfirmed(false); }}>{careers.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></label>
      <fieldset><legend>Choose a plan length</legend><label><input aria-label="30-day plan" type="radio" name="duration" checked={duration === 30} onChange={() => { setDuration(30); setConfirmed(false); }} /> 30-day plan</label>{allowance === 90 && <label><input aria-label="90-day plan" type="radio" name="duration" checked={duration === 90} onChange={() => { setDuration(90); setConfirmed(false); }} /> 90-day plan</label>}</fieldset>
      <label>Cadence<select value={cadence} onChange={(event) => { setCadence(event.target.value); setConfirmed(false); }}><option value="balanced">Balanced</option><option value="focused">Focused</option></select></label>
      <p className="growth-helper">Available directions come from your frozen assessment result. Creating a plan does not change that report.</p>
      <label className="growth-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I reviewed this direction, duration, and cadence.</label>
      <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || !confirmed || !career}>{saving ? 'Creating…' : 'Create my plan'}</button><button type="button" className="btn btn-secondary" onClick={() => { setChoosing(false); setConfirmed(false); }}>Cancel</button></div>
    </form></section>}
    <section className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">My plans</span><h2>Your private action plans</h2></div></div>
      {plans.length ? <div className="growth-card-grid">{plans.map((plan) => <article className="growth-card" key={plan.id}><span className={`growth-status growth-status-${plan.status}`}>{plan.status.replaceAll('_', ' ')}</span><h3>{plan.targetCareerLabel || plan.targetCareerId.replaceAll('-', ' ')}</h3><p>{plan.durationDays}-day plan · {plan.cadence}</p><Link className="growth-text-link" href={`/growth/plans/${plan.id}`}>Open plan <span aria-hidden="true">→</span></Link></article>)}</div> : <p>No plan has been created yet. Plans, check-ins, and reviews stay private by default.</p>}
    </section>
  </main>;
}

export function GrowthPlan({ planId }: { planId: string }) {
  type PlanData = { plan: PlanSummary; items: PlanItem[]; reviews: Review[]; achievements: Achievement[]; shares?: OwnerShare[]; metrics: { actionProgress: number; momentum: number } | null };
  const [data, setData] = useState<PlanData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [dialogItem, setDialogItem] = useState<PlanItem | null>(null);
  const [checkin, setCheckin] = useState({ status: 'in_progress', obstacleCode: '', privateNote: '' });
  const [saving, setSaving] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState({ completedActions: '', obstacleTags: [] as string[], privateReflection: '', nextActionId: '', confirmed: false });
  const [sharePreview, setSharePreview] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shares, setShares] = useState<OwnerShare[]>([]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const load = useCallback(() => api<PlanData>(`/v1/growth/plans/${planId}`).then((value) => { setData(value); setShares(value.shares || []); setReview((current) => ({ ...current, nextActionId: current.nextActionId || value.items.find((item) => !['done', 'skipped'].includes(item.status))?.id || value.items[0]?.id || '' })); }).catch(setError), [planId]);
  useEffect(() => { void load(); }, [load]);
  const loadShares = useCallback(() => api<{ shares: OwnerShare[] }>('/v1/growth/shares').then((value) => setShares(value.shares.filter((share) => share.planId === planId))).catch(setError), [planId]);
  const closeDialog = useCallback(() => { setDialogItem(null); requestAnimationFrame(() => triggerRef.current?.focus()); }, []);
  useEffect(() => { if (!dialogItem) return; const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDialog(); }; document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey); }, [dialogItem, closeDialog]);

  async function changePlan(status: 'active' | 'paused' | 'completed') {
    if (!data) return; setSaving(true); setError(null);
    try { await api<{ plan: PlanSummary }>(`/v1/growth/plans/${planId}`, { method: 'PATCH', headers: { 'If-Match': String(data.plan.planVersion), 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ status }) }); await load(); } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function saveCheckin() {
    if (!dialogItem) return; setSaving(true); setError(null);
    try { await api(`/v1/growth/plans/${planId}/items/${dialogItem.id}/checkins`, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ status: checkin.status, obstacleCode: checkin.obstacleCode || null, privateNote: checkin.privateNote }) }); closeDialog(); await load(); } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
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
    if (!data?.achievements.length) return;
    const achievement = data.plan.status === 'completed'
      ? data.achievements.find((item) => item.badgeCode === `plan_${data.plan.durationDays}_complete`)
      : data.achievements[0];
    if (!achievement) return;
    setSaving(true); setError(null);
    try {
      const result = await api<{ share: { url: string } }>('/v1/growth/shares', { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ planId, fields: ['planDuration', 'actionPhase', 'achievementCode', 'completionBand'], achievementCode: achievement.badgeCode, channel: 'link', confirmed: true, previewConfirmationVersion: 'growth-share-preview-v1' }) });
      setShareUrl(`${window.location.origin}${result.share.url}`); setSharePreview(false); await loadShares();
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function revokeShare(shareId: string) {
    setSaving(true); setError(null);
    try { await api(`/v1/growth/shares/${shareId}`, { method: 'DELETE', headers: { 'Idempotency-Key': newIdempotencyKey() } }); await loadShares(); }
    catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }

  if (error && !data) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!data) return <main id="main" className="growth-shell"><GrowthLoading /></main>;
  const { plan, items, metrics, achievements, reviews } = data;
  const nextItem = items.find((item) => !['done', 'skipped'].includes(item.status));
  const shareAchievement = plan.status === 'completed' ? achievements.find((item) => item.badgeCode === `plan_${plan.durationDays}_complete`) : achievements[0];
  return <main id="main" className="growth-shell">
    <section className="growth-plan-header"><div><Link className="growth-back" href="/growth">← Career Growth</Link><span className="growth-eyebrow">{plan.durationDays}-day private plan</span><h1>{plan.targetCareerLabel || plan.targetCareerId.replaceAll('-', ' ')}</h1><p>{plan.startLocalDate} – {plan.expiresLocalDate}</p></div><div className="growth-hero-actions">{plan.status === 'draft' && <button className="btn btn-primary" disabled={saving} onClick={() => changePlan('active')}>Activate plan</button>}{plan.status === 'active' && <button className="btn btn-secondary" disabled={saving} onClick={() => changePlan('paused')}>Pause plan</button>}{plan.status === 'paused' && <button className="btn btn-primary" disabled={saving} onClick={() => changePlan('active')}>Resume plan</button>}{['active', 'paused'].includes(plan.status) && items.length > 0 && items.every((item) => item.status === 'done') && <button className="btn btn-primary" disabled={saving} onClick={() => { if (window.confirm('Complete this plan? Completed plans become read-only.')) void changePlan('completed'); }}>Complete plan</button>}</div></section>
    {error && <div className="growth-inline-error" role="alert">{error.message}</div>}
    <section className="growth-metrics" aria-label="Private progress summary"><article><strong>{metrics?.actionProgress ?? 0}%</strong><span>Action progress</span></article><article><strong>{metrics?.momentum ?? 0}%</strong><span>Momentum</span></article><p>Progress summarizes plan activity only. It is not a credential, ranking, or forecast.</p></section>
    <section className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">Action plan</span><h2>Your next actions</h2></div><button ref={triggerRef} className="btn btn-primary" disabled={plan.status !== 'active' || !nextItem} onClick={() => { setDialogItem(nextItem || null); setCheckin({ status: nextItem?.status === 'in_progress' ? 'in_progress' : 'in_progress', obstacleCode: '', privateNote: '' }); }}>Record today’s check-in</button></div>
      <div className="growth-action-list">{items.map((item) => <article className="growth-action" key={item.id}><div><span className="growth-phase">{item.phase}</span><h3>{item.title}</h3><p>Due {item.dueLocalDate}</p></div><span className={`growth-status growth-status-${item.status}`}>{item.status.replaceAll('_', ' ')}</span></article>)}</div>
    </section>
    <section className="growth-panel"><div className="growth-section-heading"><div><span className="growth-eyebrow">Weekly review</span><h2>Notice what moved forward.</h2><p>Record what you completed, private obstacles, and one focus action for next week.</p></div><button className="btn btn-secondary" disabled={plan.status !== 'active' || !items.length} onClick={() => setReviewOpen(true)}>Start review</button></div>
      {reviews.map((item) => <article className="growth-review" key={item.id}><strong>Week {item.weekIndex}</strong><p>{item.completedActions}</p></article>)}
      {reviewOpen && <form className="growth-review-form" onSubmit={saveReview}>
        <label>What did you complete this week?<textarea maxLength={500} required value={review.completedActions} onChange={(event) => setReview({ ...review, completedActions: event.target.value, confirmed: false })} /></label>
        <fieldset><legend>What got in the way? (optional)</legend>{[['time', 'Time'], ['clarity', 'Clarity'], ['materials', 'Materials'], ['confidence', 'Confidence'], ['other', 'Other']].map(([value, label]) => <label key={value}><input type="checkbox" checked={review.obstacleTags.includes(value)} onChange={(event) => setReview({ ...review, obstacleTags: event.target.checked ? [...review.obstacleTags, value] : review.obstacleTags.filter((tag) => tag !== value), confirmed: false })} /> {label}</label>)}</fieldset>
        <label>Private reflection (optional)<textarea maxLength={500} value={review.privateReflection} onChange={(event) => setReview({ ...review, privateReflection: event.target.value, confirmed: false })} /></label>
        <label>One focus action for next week<select required value={review.nextActionId} onChange={(event) => setReview({ ...review, nextActionId: event.target.value, confirmed: false })}>{items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="growth-confirm"><input type="checkbox" checked={review.confirmed} onChange={(event) => setReview({ ...review, confirmed: event.target.checked })} /> I reviewed this private weekly record.</label>
        <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving || !review.confirmed}>Save weekly review</button><button type="button" className="btn btn-secondary" onClick={() => setReviewOpen(false)}>Cancel</button></div>
      </form>}
    </section>
    <section className="growth-panel"><span className="growth-eyebrow">Private achievements</span><h2>Milestones from your activity</h2><p>These are personal records of activity in your plan. They are not certificates, qualifications, rankings, or forecasts.</p>{achievements.length ? <div className="growth-achievement-row">{achievements.map((achievement) => <span className="growth-badge" key={achievement.badgeCode}>{achievement.badgeCode.replaceAll('_', ' ')}</span>)}</div> : <p>Milestones appear as you record activity in your plan.</p>}
      <button className="btn btn-secondary" disabled={!shareAchievement || saving} onClick={() => setSharePreview(true)}>Create share link</button>
      {sharePreview && shareAchievement && <section className="growth-share-preview" aria-label="Share preview"><h3>Review the fields in this link</h3><ul><li>Anonymous display</li><li>{plan.durationDays}-day plan</li><li>Current action phase</li><li>{shareAchievement.badgeCode.replaceAll('_', ' ')}</li><li>Completion band</li></ul><p>Reflections, notes, assessment results, reports, payment, and account data are excluded.</p><div className="growth-form-actions"><button className="btn btn-primary" disabled={saving} onClick={createShare}>Confirm and create link</button><button className="btn btn-secondary" onClick={() => setSharePreview(false)}>Cancel</button></div></section>}
      {shareUrl && <div className="growth-share-output" role="status"><label>Private share link<input readOnly value={shareUrl} /></label><p>This limited link expires in 30 days and can be revoked.</p></div>}
      {shares.length > 0 && <div className="growth-action-list" aria-label="Your share links">{shares.map((share) => <article className="growth-action" key={share.id}><div><strong>{share.snapshot.achievementCode?.replaceAll('_', ' ') || 'Progress card'}</strong><p>Created {share.createdAt.slice(0, 10)} · expires {share.expiresAt.slice(0, 10)}</p></div>{share.revokedAt ? <span className="growth-status">revoked</span> : <button className="btn btn-secondary" disabled={saving} onClick={() => revokeShare(share.id)}>Revoke</button>}</article>)}</div>}
    </section>
    {dialogItem && <div className="growth-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}><section className="growth-dialog" role="dialog" aria-modal="true" aria-labelledby="growth-checkin-title"><button className="growth-dialog-close" aria-label="Close check-in" onClick={closeDialog}>×</button><span className="growth-eyebrow">Private record</span><h2 id="growth-checkin-title">Record today’s check-in</h2><p>One check-in is saved for each action on each local date.</p><strong>{dialogItem.title}</strong>
      <label>Action status<select autoFocus value={checkin.status} onChange={(event) => setCheckin({ ...checkin, status: event.target.value })}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="done">Done</option><option value="skipped">Skipped</option></select></label>
      <label>What got in the way? (optional)<select value={checkin.obstacleCode} onChange={(event) => setCheckin({ ...checkin, obstacleCode: event.target.value })}><option value="">No obstacle selected</option><option value="time">Time</option><option value="clarity">Clarity</option><option value="materials">Materials</option><option value="confidence">Confidence</option><option value="other">Other</option></select></label>
      <label>Private note (optional)<textarea maxLength={280} value={checkin.privateNote} onChange={(event) => setCheckin({ ...checkin, privateNote: event.target.value })} /></label>
      <div className="growth-form-actions"><button className="btn btn-primary" disabled={saving} onClick={saveCheckin}>Save check-in</button><button className="btn btn-secondary" onClick={closeDialog}>Cancel</button></div></section></div>}
  </main>;
}

export function GrowthLibrary({ kind }: { kind: 'career' | 'interview' }) {
  const endpoint = kind === 'career' ? '/v1/growth/library' : '/v1/growth/interview-library';
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [filter, setFilter] = useState('All');
  useEffect(() => { api<{ items: LibraryItem[] }>(endpoint).then((value) => setItems(value.items)).catch(setError); }, [endpoint]);
  const categories = useMemo(() => ['All', ...Array.from(new Set((items || []).map((item) => item.type)))], [items]);
  const visible = useMemo(() => (items || []).filter((item) => filter === 'All' || item.type === filter), [items, filter]);
  async function setState(item: LibraryItem, next: { saved: boolean; completed: boolean }) {
    try { await api(endpoint, { method: 'POST', headers: { 'Idempotency-Key': newIdempotencyKey() }, body: JSON.stringify({ itemId: item.id, ...next }) }); setItems((current) => current?.map((value) => value.id === item.id ? { ...value, ...next } : value) || []); } catch (caught) { setError(caught as ApiError); }
  }
  if (error && !items) return <main id="main" className="growth-shell"><GrowthErrorState error={error} /></main>;
  if (!items) return <main id="main" className="growth-shell"><GrowthLoading /></main>;
  const interview = kind === 'interview';
  return <main id="main" className="growth-shell"><section className="growth-library-hero"><Link className="growth-back" href="/growth">← Career Growth</Link><span className="growth-eyebrow">Platform curated</span><h1>{interview ? 'Interview Library' : 'Career Library'}</h1><p>{interview ? 'Explore curated questions, preparation frameworks, and self-checks. Use examples you can support.' : 'Browse platform-curated resources for career research and practical preparation. Review source and status before relying on an item.'}</p></section>
    {items.length > 0 && <nav className="growth-filter-row" aria-label="Library categories">{categories.map((category) => <button aria-pressed={filter === category} key={category} onClick={() => setFilter(category)}>{category.replaceAll('_', ' ')}</button>)}</nav>}
    {error && <div className="growth-inline-error" role="alert">{error.message}</div>}
    {visible.length ? <section className="growth-library-grid">{visible.map((item) => <article className="growth-library-card" key={item.id}><div className="growth-card-meta"><span>{item.type.replaceAll('_', ' ')}</span>{item.reviewedAt && <span>Reviewed {item.reviewedAt}</span>}</div><h2>{item.title}</h2><p>{item.summary}</p>{interview ? <div className="growth-library-details"><p><strong>What it checks</strong>{item.intent}</p><p><strong>Answer structure</strong>{item.structure}</p><p><strong>Example</strong>{item.example}</p></div> : <><p className="growth-source">Source: {item.sourceUrl ? <a href={item.sourceUrl} rel="noreferrer" target="_blank">{item.sourceName || 'Reviewed source'}</a> : 'Platform content'}</p>{item.sourceRights && <p className="growth-helper">{item.sourceRights}</p>}</>}<div className="growth-card-actions"><button className="btn btn-secondary" onClick={() => setState(item, { saved: !item.saved, completed: item.completed })}>{item.saved ? 'Saved privately' : 'Save privately'}</button><button className="btn btn-secondary" onClick={() => setState(item, { saved: item.saved, completed: !item.completed })}>{item.completed ? 'Completed privately' : 'Mark complete'}</button></div></article>)}</section> : <section className="growth-state-card"><h2>Reviewed resources are not available yet.</h2><p>Items appear only after source, rights, owner, publication, and review metadata have been approved.</p></section>}
    {interview && <section className="growth-private-practice"><div><span className="growth-eyebrow">Private Practice</span><h2>Private Practice is not available yet.</h2><p>No answer field or practice text is collected until a separate data and API contract is approved.</p></div><button className="btn btn-secondary" disabled>Private Practice unavailable</button></section>}
  </main>;
}

export function GrowthShare({ token }: { token: string }) {
  const [share, setShare] = useState<{ card: ShareCard; expiresAt: string } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => { api<{ card: ShareCard; expiresAt: string }>(`/v1/growth/shares/${encodeURIComponent(token)}`).then(setShare).catch(setError); }, [token]);
  if (!share && !error) return <main id="main" className="growth-share-page"><GrowthLoading /></main>;
  if (error) return <main id="main" className="growth-share-page"><section className="growth-share-expired"><span className="growth-eyebrow">Private progress card</span><h1>This progress card is no longer available.</h1><p>The owner may have revoked it, or the link may have expired. No plan details are shown.</p><Link className="btn btn-primary" href="/">Visit AI Career Test</Link></section></main>;
  const card = share!.card;
  return <main id="main" className="growth-share-page"><article className="growth-public-card"><span className="growth-eyebrow">Shared progress card · Anonymous</span><div className="growth-badge-mark" aria-hidden="true">✓</div><h1>{card.achievementCode?.replaceAll('_', ' ') || 'Progress milestone'}</h1><p className="growth-share-stage">{card.planDuration}-day plan{card.actionPhase ? ` · ${card.actionPhase} phase` : ''}</p>{card.completionBand && <p className="growth-share-band">{card.completionBand} progress band</p>}<p className="growth-share-safety">This limited card does not include plan details, reflections, practice notes, assessment results, reports, payment, or account information.</p><small>Link expires {share!.expiresAt.slice(0, 10)}</small></article></main>;
}
