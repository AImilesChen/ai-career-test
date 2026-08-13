'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type Session, type WorkspaceAccess, type WorkspaceCapabilityState } from '@/lib/api';
import { deriveWorkspaceStatusModel, type ResumePackState, type WorkspaceResource } from './workspace-status';

type Tab = 'reports' | 'tools' | 'resume' | 'growth' | 'coach' | 'jobs';
type PurchaseState = 'Paid' | 'Refunded' | 'Pending' | 'Failed' | 'Revoked';

function purchaseState(resource: WorkspaceResource): PurchaseState {
  if (resource.status === 'refunded') return 'Refunded';
  if (resource.status === 'failed') return 'Failed';
  if (resource.entitlement === 'revoked') return 'Revoked';
  if ((resource.status === 'paid' || resource.status === 'fulfilled') && resource.entitlement === 'active') return 'Paid';
  return 'Pending';
}

function formatPurchaseAmount(resource: WorkspaceResource): string | null {
  if (!Number.isSafeInteger(resource.amount) || Number(resource.amount) < 0 || !resource.currency) return null;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: resource.currency.toUpperCase() }).format(Number(resource.amount) / 100);
  } catch {
    return null;
  }
}

function formatPurchaseDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function displayOrderReference(value: string): string {
  return value.length <= 18 ? value : `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function refundReviewHref(report: WorkspaceResource, addon: WorkspaceResource | undefined, accountEmail?: string) {
  const product = report.plan === 'resume' ? 'Resume Direction Pack' : 'Full Career Report';
  const subject = `Refund review request — ${report.orderId}`;
  const orderReferences = addon ? `${report.orderId}\nUpgrade reference: ${addon.orderId}` : report.orderId;
  const body = `Account email: ${accountEmail || '[account email]'}\nOrder reference: ${orderReferences}\nProduct: ${product}\nRefund-review reason:\n\nDo not include passwords or payment card details.`;
  return `mailto:support@aicareertest.work?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function PurchaseDetails({ report, addon, accountEmail }: { report: WorkspaceResource; addon?: WorkspaceResource; accountEmail?: string }) {
  const directPack = report.plan === 'resume';
  const productLabel = directPack ? 'Resume Direction Pack' : 'Full Career Report';
  const reportAmount = formatPurchaseAmount(report);
  if (!reportAmount) return null;
  const addonAmount = addon ? formatPurchaseAmount(addon) : null;
  const reportPaid = purchaseState(report) === 'Paid';
  const addonPaid = Boolean(addon && addonAmount && purchaseState(addon) === 'Paid');
  const sameCurrency = !addonPaid || addon?.currency?.toLowerCase() === report.currency?.toLowerCase();
  const totalAmount = (reportPaid ? Number(report.amount) : 0) + (addonPaid && sameCurrency ? Number(addon?.amount) : 0);
  const total = sameCurrency ? formatPurchaseAmount({ ...report, amount: totalAmount }) : null;
  const currentAccess = directPack && reportPaid
    ? 'Resume Direction Pack · Active'
    : addonPaid
      ? 'Resume Direction Pack · Active'
      : reportPaid
      ? 'Full Career Report · Active'
      : purchaseState(report) === 'Pending'
        ? 'Not active · Payment pending'
        : 'No current access';
  return <details className="workspace-purchase-details">
    <summary>View purchase details</summary>
    <div className="workspace-purchase-body">
      <h3>Purchase details</h3>
      <dl>
        <div><dt>{productLabel}</dt><dd>{reportAmount} · {purchaseState(report)}</dd></div>
        {addon && addonAmount ? <div><dt>Resume Direction Pack upgrade</dt><dd>{addonAmount} · {purchaseState(addon)}</dd></div> : null}
        <div><dt>Purchased</dt><dd>{formatPurchaseDate(report.createdAt)}</dd></div>
        <div><dt>Order reference</dt><dd>{displayOrderReference(report.orderId)}</dd></div>
        {addon ? <div><dt>Upgrade reference</dt><dd>{displayOrderReference(addon.orderId)}</dd></div> : null}
        <div><dt>Current access</dt><dd>{currentAccess}</dd></div>
        <div><dt>Package total</dt><dd>{total ?? 'Unavailable'}</dd></div>
      </dl>
      {reportPaid && addonPaid && sameCurrency ? <p>Paid in two transactions: {reportAmount} for the original report and {addonAmount} for the upgrade.</p> : null}
      <div className="workspace-purchase-actions"><Link href="/refund-policy">Refund Policy</Link><a href={refundReviewHref(report, addon, accountEmail)}>Request refund review</a></div>
    </div>
  </details>;
}

type AddonEligibility = { eligible: boolean; expiresAt?: string; code?: string };
function ResumeDirectionState({ state }: { state: ResumePackState }) {
  if (state === 'active') return <div id="workspace-resume" role="tabpanel" aria-labelledby="workspace-tab-resume" className="workspace-tool-card"><div><span className="status-chip">Resume Direction Pack active</span><h2>Your private resume tools are ready</h2><p>Continue with ATS checking, evidence-led revisions, cover letters, interview practice, and the finite actions included with your Pack.</p><ul><li>4 complete ATS scans with an optional JD each time</li><li>3 tailoring uses · 5 ATS exports</li><li>Server verification still applies to every private action</li></ul></div><Link className="btn btn-primary" href="/ats-resume-checker">Open resume tools</Link></div>;
  if (state === 'activation_required') return <div id="workspace-resume" role="tabpanel" aria-labelledby="workspace-tab-resume" className="workspace-tool-card"><div><span className="status-chip">Activation required</span><h2>Activate your included Career Growth plan</h2><p>Your payment is confirmed. Choose an eligible assessment direction and create the included plan before opening private Pack tools.</p><ul><li>No additional payment</li><li>Your original assessment stays unchanged</li><li>Private tools unlock only after server-confirmed activation</li></ul></div><Link className="btn btn-primary" href="/growth">Activate included access</Link></div>;
  return <div id="workspace-resume" role="tabpanel" aria-labelledby="workspace-tab-resume" className="workspace-tool-card workspace-locked"><div><span className="status-chip">Resume Direction Pack required</span><h2>Unlock private resume tools</h2><p>Your account does not currently have active Resume Direction Pack access. Review the one-time plan before opening private tools.</p><ul><li>No subscription or automatic renewal</li><li>Private actions require verified access</li><li>Free career and interview resources remain available</li></ul></div><Link className="btn btn-primary" href="/pricing">Review one-time access</Link></div>;
}

function EmptyReportState({ resumePackState, openResume }: { resumePackState: ResumePackState; openResume: () => void }) {
  if (resumePackState === 'active') return <div className="workspace-status-card"><span className="workspace-empty-icon" aria-hidden="true">✓</span><h2>Your Resume Direction Pack is active</h2><p>You do not have a Career Report in this account, but your verified private Resume Direction tools remain available.</p><button className="btn btn-primary" type="button" onClick={openResume}>Open Resume Direction</button></div>;
  if (resumePackState === 'activation_required') return <div className="workspace-status-card"><span className="workspace-empty-icon" aria-hidden="true">↗</span><h2>Finish activating your included access</h2><p>Your payment is confirmed. Create the included Career Growth plan to activate private Resume Direction tools.</p><Link className="btn btn-primary" href="/growth">Continue activation</Link></div>;
  return <div className="workspace-status-card"><span className="workspace-empty-icon" aria-hidden="true">◎</span><h2>No reports yet</h2><p>Report purchases tied to this Google account will appear here with their verified delivery status.</p><Link className="btn btn-primary" href="/test">Start a new assessment</Link></div>;
}

function addonCheckoutKey(orderId: string): string {
  return `addon-checkout:${orderId}`;
}
const tabs: Array<[Tab, string]> = [['reports', 'Career Reports'], ['tools', 'Career Toolkit'], ['resume', 'Resume Direction'], ['growth', 'Career Growth'], ['coach', 'Career Coach'], ['jobs', 'Job Feed']];
const careerTools = [
  ['Resume Builder', 'Create and version a resume from scratch.', '/workspace/resumes', 'resumeBuilder'],
  ['Resume Templates', 'Compare 12 ATS-friendly layouts built from seven core templates. Browsing is free; private building and export access is verified separately.', '/resume-templates', null],
  ['Cover Letter Builder', 'Draft role-specific letters from your own evidence.', '/workspace/cover-letters', 'coverLetterBuilder'],
  ['Interview Practice', 'Prepare evidence notes from reviewed interview guides.', '/workspace/interview-practice', 'interviewPractice'],
  ['Text Mock Interviews', 'Run private text practice sessions and review feedback.', '/workspace/mock-interviews', 'textMockInterview'],
  ['Negotiation Planner', 'Plan compensation goals, evidence, and fallback positions.', '/workspace/negotiations', 'negotiationPlanner'],
] as const;

const capabilityLabels: Partial<Record<WorkspaceCapabilityState, string>> = {
  available: 'Ready to use', empty: 'Ready — no saved items yet', needs_prerequisite: 'Setup needed', in_progress: 'In progress',
  quota_exhausted: 'Quota used', temporarily_unavailable: 'Temporarily unavailable', expired: 'Expired', refunded: 'Refunded', locked: 'Locked',
};
const openCapabilityStates = new Set<WorkspaceCapabilityState>(['available', 'empty', 'in_progress']);
function capabilityAction(title: string, href: string, state: WorkspaceCapabilityState, access: WorkspaceAccess) {
  if (title === 'Resume Templates') return { href, label: `Open ${title}` };
  if (state === 'available' || state === 'empty' || state === 'in_progress') return { href, label: `Open ${title}` };
  if (title === 'Cover Letter Builder' && state === 'needs_prerequisite' && access.access === 'active') {
    return { href: '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew', label: 'Create resume first' };
  }
  if (state === 'needs_prerequisite') return { href: '/growth', label: 'Finish activation' };
  if (state === 'temporarily_unavailable') return { href, label: 'Retry' };
  return { href: '/pricing', label: 'Review access' };
}
function accessExpiry(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

type VerifiedReportStatus = 'Ready' | 'Generating' | 'Payment pending' | 'Refunded' | 'Needs attention';

function verifiedReportStatus(resource: WorkspaceResource): VerifiedReportStatus {
  if (resource.status === 'refunded' || resource.entitlement === 'revoked') return 'Refunded';
  if (resource.status === 'failed' || resource.reportStatus === 'failed' || resource.reportStatus === 'failed_final') return 'Needs attention';
  if (resource.reportStatus === 'ready' && resource.status === 'fulfilled' && resource.entitlement === 'active') return 'Ready';
  if (['queued', 'generating', 'retry_wait'].includes(resource.reportStatus || '')) return 'Generating';
  if (resource.status === 'fulfilled' && resource.entitlement === 'active') return 'Needs attention';
  return 'Payment pending';
}

export function ResumeWorkspace() {
  const searchParams = useSearchParams();
  const returnTo = searchParams?.get('returnTo') === '/workspace/cover-letters/new' ? '/workspace/cover-letters/new' : '';
  const requestedTab = searchParams?.get('tab');
  const initialTab: Tab = requestedTab === 'tools' || requestedTab === 'resume' || requestedTab === 'growth' || requestedTab === 'coach' || requestedTab === 'jobs' ? requestedTab : 'reports';
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const oauthReturn = returnTo ? `/workspace?tab=${tab}&returnTo=${encodeURIComponent(returnTo)}` : '/workspace';
  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  useEffect(() => {
    if (typeof activeTabRef.current?.scrollIntoView === 'function') {
      activeTabRef.current.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    }
  }, [tab]);
  const [resources, setResources] = useState<WorkspaceResource[]>([]);
  const [accessSummary, setAccessSummary] = useState<WorkspaceAccess | null>(null);
  const [addonEligibility, setAddonEligibility] = useState<Record<string, AddonEligibility>>({});
  const [upgradeOrderId, setUpgradeOrderId] = useState('');
  const [upgradeError, setUpgradeError] = useState<Record<string, string>>({});
  useEffect(() => {
    api.getSession().then(async (value) => {
      setSession(value);
      setError(null);
      if (value.user) {
        const [response, verifiedAccess] = await Promise.all([fetch('/v1/workspace'), api.getWorkspaceAccess()]);
        if (!response.ok) throw new ApiError('Workspace resources could not be loaded.', response.status, 'workspace_load_failed');
        const body = await response.json() as { resources?: WorkspaceResource[] };
        setAccessSummary(verifiedAccess);
        const nextResources = body.resources || [];
        setResources(nextResources);
        const reportOrders = nextResources.filter((resource) => resource.plan === 'report' && resource.status === 'fulfilled' && resource.entitlement === 'active');
        void Promise.all(reportOrders.map(async (resource) => {
          try {
            return [resource.orderId, await api.getAddonEligibility(resource.assessmentId, resource.orderId)] as const;
          } catch {
            return [resource.orderId, { eligible: false, code: 'eligibility_unavailable' }] as const;
          }
        })).then((eligibilityPairs) => setAddonEligibility(Object.fromEntries(eligibilityPairs)));
      }
    }).catch((caught) => setError(caught instanceof ApiError ? caught : new ApiError('Session verification failed.', 0, 'network_error'))).finally(() => setLoaded(true));
  }, []);
  const statusModel = deriveWorkspaceStatusModel(session?.access?.resumeDirectionPack, resources);
  const reportResources = statusModel.reports.visible;
  const resumePackState = statusModel.resumePack;

  async function startAddonCheckout(resource: WorkspaceResource) {
    if (!addonEligibility[resource.orderId]?.eligible || upgradeOrderId) return;
    setUpgradeOrderId(resource.orderId);
    setUpgradeError((current) => ({ ...current, [resource.orderId]: '' }));
    try {
      const checkout = await api.createCheckout('report_to_resume_addon', resource.assessmentId, resource.orderId, addonCheckoutKey(resource.orderId));
      window.location.assign(checkout.url);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Upgrade checkout could not be started.';
      setUpgradeError((current) => ({ ...current, [resource.orderId]: message }));
      setUpgradeOrderId('');
    }
  }

  return (
    <main id="main" className="resume-main workspace-page">
      <div className="shell workspace-composition">
        <aside className="workspace-sidebar">
          <h2>Workspace</h2>
          <div role="tablist" aria-label="Workspace sections">
            {tabs.map(([key, label]) => <button id={`workspace-tab-${key}`} key={key} ref={tab === key ? activeTabRef : undefined} role="tab" aria-selected={tab === key} aria-controls={`workspace-${key}`} onClick={() => setTab(key)}><span>{label}</span><span aria-hidden="true">›</span></button>)}
          </div>
          <div className="workspace-sidebar-links"><Link href="/">Return to Home</Link><a href="mailto:support@aicareertest.work">Contact Support</a></div>
        </aside>
        <section className="workspace-content">
          <header className="workspace-page-heading">
            <p className="eyebrow">Private account workspace</p>
            <h1>{tab === 'reports' ? 'My Reports' : tabs.find(([key]) => key === tab)?.[1]}</h1>
            <p>{tab === 'reports' ? 'View resources only after ownership and entitlement are verified.' : tab === 'tools' ? 'Open private application and interview tools from one verified workspace.' : tab === 'resume' ? 'Private evidence-led diagnostics and traceable resume revisions.' : tab === 'growth' ? 'Turn an assessment direction into a private action plan you can revisit.' : tab === 'coach' ? 'Structured career questions require a verified eligible assessment.' : 'Curated opportunities require a verified eligible assessment and a live provider response.'}</p>
          </header>

          {tab === 'tools' && <section id="workspace-tools" role="tabpanel" aria-labelledby="workspace-tab-tools">
            <div id="career-toolkit" className="workspace-page-heading"><p className="eyebrow">Application and interview tools</p><h2>Career Toolkit</h2><p>Every tool stays visible. Status and actions below come from the verified server entitlement contract.</p></div>
            {accessSummary && <article className="workspace-tool-card" aria-label="Verified entitlement summary"><div><span className="status-chip">{accessSummary.access === 'active' ? 'Active' : accessSummary.access === 'activation_required' ? 'Activation required' : 'No active pack'}</span><h2>Your verified access</h2><p>{accessSummary.product === 'resume_direction_pack' ? 'Resume Direction Pack' : accessSummary.product === 'career_report' ? 'Full Career Report' : 'No paid product active'}{accessSummary.expiresAt ? ` · Valid until ${accessExpiry(accessSummary.expiresAt)}` : ''}</p>{accessSummary.assessmentId && <p>Assessment {accessSummary.assessmentId.slice(0, 8)} · server verified</p>}{typeof accessSummary.capabilities.careerCoach?.used === 'number' && <p>{accessSummary.capabilities.careerCoach.used}/{accessSummary.capabilities.careerCoach.limit ?? 5} sessions used</p>}</div>{accessSummary.access !== 'active' && <Link className="btn btn-secondary" href={accessSummary.access === 'activation_required' ? '/growth' : '/pricing'}>{accessSummary.access === 'activation_required' ? 'Continue activation' : 'Compare one-time access'}</Link>}</article>}
            <div className="journey-card-grid">
              {careerTools.map(([title, description, href, capabilityKey]) => {
                const verified = capabilityKey ? accessSummary?.capabilities[capabilityKey] : { state: 'available' as WorkspaceCapabilityState };
                const state = verified?.state ?? 'locked';
                const action = !capabilityKey
                  ? { href, label: `Open ${title}` }
                  : accessSummary
                    ? capabilityAction(title, href, state, accessSummary)
                    : { href: '/pricing', label: 'Review access' };
                const statusLabel = capabilityKey ? capabilityLabels[state] : 'Free resource';
                const isOpen = !capabilityKey || openCapabilityStates.has(state);
                return <article className={`journey-card${isOpen ? '' : ' workspace-locked'}`} key={href}>{statusLabel && <span className="status-chip">{statusLabel}</span>}<h3>{title}</h3><p>{description}</p>{verified?.prerequisite && <p>{verified.prerequisite}</p>}<Link className="btn btn-secondary" href={action.href}>{action.label}</Link></article>;
              })}
            </div>
          </section>}

          {!loaded && <div className="workspace-status-card" aria-live="polite"><div className="resume-spinner"/><h2>Verifying your workspace…</h2><p>Checking the current server session. No resources are shown until verification completes.</p></div>}
          {loaded && error && <div className="resume-alert resume-alert-error" role="alert"><strong>Workspace access could not be verified</strong><span>{error.message}</span><Link className="btn btn-secondary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(oauthReturn)}`}>Sign in with Google</Link></div>}
          {loaded && !error && !session?.user && <div className="workspace-status-card"><h2>Sign in to restore owned resources</h2><p>Google OAuth returns you here. Anonymous scans remain accessible only through their scan-owner key.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(oauthReturn)}`}>Sign in with Google</Link></div>}

          {loaded && !error && session?.user && <section className="workspace-account-strip" aria-label="Verified account"><div><span>Signed in</span><h2>Welcome back{session.user.name ? `, ${session.user.name}` : ''}</h2></div><div><span>Career Coach</span><strong>{statusModel.coach.state === 'available' ? 'Available' : 'Requires active report'}</strong></div><div><span>Job Feed</span><strong>{statusModel.jobFeed.state === 'available' ? 'Available' : 'Requires eligible access'}</strong></div></section>}
          {loaded && !error && session?.user && tab === 'reports' && (
            <div id="workspace-reports" role="tabpanel" aria-labelledby="workspace-tab-reports" aria-live="polite">
              {reportResources.length ? reportResources.map((resource) => {
                const reportStatus = verifiedReportStatus(resource);
                const addon = resources
                  .filter((candidate) => candidate.plan === 'report_to_resume_addon' && candidate.originalOrderId === resource.orderId && candidate.assessmentId === resource.assessmentId)
                  .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
                const deliveryHref = `/results/${encodeURIComponent(resource.assessmentId)}#full-report`;
                const canRetry = reportStatus === 'Needs attention' && resource.status === 'fulfilled' && resource.entitlement === 'active';
                const actionLabel = reportStatus === 'Ready' ? 'View report' : canRetry ? 'Retry report' : reportStatus === 'Needs attention' ? 'Contact support' : null;
                const actionHref = reportStatus === 'Needs attention' && !canRetry ? 'mailto:support@aicareertest.work' : deliveryHref;
                const statusCopy = reportStatus === 'Ready'
                  ? 'secure report available'
                  : reportStatus === 'Generating'
                    ? 'report generation is in progress'
                    : reportStatus === 'Payment pending'
                      ? 'payment is not yet fulfilled'
                      : reportStatus === 'Refunded'
                        ? 'access revoked after refund'
                        : 'open the delivery panel to retry';
                return (
                  <article className="workspace-tool-card" key={resource.orderId}>
                    <div><span className="status-chip">{reportStatus}</span><h2>Career report</h2><p>Assessment {resource.assessmentId.slice(0, 8)} · {statusCopy}</p>
                      {addonEligibility[resource.orderId]?.eligible && <div className="workspace-addon-offer"><strong>Resume Direction Pack upgrade</strong><p>Pay $10 more within 30 days to add resume, cover letter, interview, negotiation, and ATS tools. Your total stays $19.99.</p>{upgradeError[resource.orderId] && <p className="error" role="alert">{upgradeError[resource.orderId]}</p>}</div>}
                      <PurchaseDetails report={resource} addon={addon} accountEmail={session.user?.email} />
                    </div>
                    <div className="workspace-report-actions">
                      {actionLabel ? <Link className="btn btn-primary" href={actionHref}>{actionLabel}</Link> : reportStatus === 'Generating' ? <button className="btn btn-secondary" type="button" onClick={() => window.location.reload()}>Refresh status</button> : <span className="btn btn-disabled" aria-disabled="true">{reportStatus}</span>}
                      {addonEligibility[resource.orderId]?.eligible && <button className="btn btn-secondary" type="button" disabled={Boolean(upgradeOrderId)} onClick={() => void startAddonCheckout(resource)}>{upgradeOrderId === resource.orderId ? 'Opening secure checkout…' : 'Upgrade for $10'}</button>}
                    </div>
                  </article>
                );
              }) : <EmptyReportState resumePackState={resumePackState} openResume={() => setTab('resume')} />}
            </div>
          )}
          {loaded && !error && session?.user && tab === 'resume' && <ResumeDirectionState state={resumePackState} />}
          {loaded && !error && session?.user && tab === 'growth' && <div id="workspace-growth" role="tabpanel" aria-labelledby="workspace-tab-growth">{statusModel.growth.state === 'active' ? <article className="workspace-tool-card"><div><span className="status-chip">Private workspace available</span><h2>Continue with Career Growth</h2><p>Create or continue a private 30-day or 90-day plan from an eligible assessment direction.</p><ul><li>Private check-ins and weekly reviews</li><li>Milestones and approved progress sharing</li><li>Your original assessment stays unchanged</li></ul></div><Link className="btn btn-primary" href="/growth">Open Career Growth</Link></article> : statusModel.growth.state === 'activation_required' ? <article className="workspace-tool-card"><div><span className="status-chip">Activation required</span><h2>Activate Career Growth</h2><p>Your payment is confirmed. Choose an eligible assessment direction to create the included plan and unlock private tools.</p><ul><li>No additional payment</li><li>Your original assessment stays unchanged</li><li>Access is confirmed by the server after activation</li></ul></div><Link className="btn btn-primary" href="/growth">Continue activation</Link></article> : <div className="workspace-tool-card workspace-locked"><div><span className="status-chip">Preview available</span><h2>Turn your career direction into an action plan</h2><p>Preview a 30-day or 90-day private plan with check-ins, weekly reviews, milestones, and revocable progress sharing.</p><ul><li>No subscription or automatic renewal</li><li>Plan creation requires verified one-time access</li><li>Private notes are never included in shared cards</li></ul></div><div className="growth-form-actions"><Link className="btn btn-primary" href="/growth">Preview Career Growth</Link><Link className="btn btn-secondary" href="/test">Start a free assessment</Link></div></div>}</div>}
          {loaded && !error && session?.user && tab === 'coach' && <div id="workspace-coach" role="tabpanel" aria-labelledby="workspace-tab-coach">{statusModel.coach.state === 'available' ? statusModel.coach.resources.map((resource) => <article className="workspace-tool-card" key={resource.orderId}><div><span className="status-chip">5 structured sessions per assessment</span><h2>Career Coach</h2><p>Each private session includes an opening question, up to one clarification, structured guidance, and one follow-up. The model receives only mapped intent and restricted aggregate assessment signals.</p></div><Link className="btn btn-primary" href={`/coach?assessmentId=${encodeURIComponent(resource.assessmentId)}`}>Open Coach</Link></article>) : <div className="workspace-status-card workspace-locked"><span className="status-chip">Locked</span><h2>Career Coach requires an active report</h2><p>Purchase and generate a Full Career Report to unlock five structured Coach sessions for that assessment.</p><Link className="btn btn-secondary" href="/pricing">Review eligible access</Link></div>}</div>}
          {loaded && !error && session?.user && tab === 'jobs' && <div id="workspace-jobs" role="tabpanel" aria-labelledby="workspace-tab-jobs">{statusModel.jobFeed.state === 'available' ? statusModel.jobFeed.resources.map((resource) => <article className="workspace-tool-card" key={resource.assessmentId}><div><span className="status-chip">Provider availability applies</span><h2>Job Feed</h2><p>View live provider listings selected from this assessment&apos;s top career matches.</p></div><Link className="btn btn-primary" href={`/job-feed?assessmentId=${encodeURIComponent(resource.assessmentId)}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`}>Open Job Feed</Link></article>) : <div className="workspace-status-card workspace-locked"><span className="status-chip">Locked</span><h2>Job Feed requires eligible access</h2><p>An active report or resume entitlement is required. Listings appear only after a verified provider response.</p><Link className="btn btn-secondary" href="/pricing">Review eligible access</Link></div>}</div>}
        </section>
      </div>
    </main>
  );
}
