'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type Session, type WorkspaceAccess, type WorkspaceCapabilityState } from '@/lib/api';
import { rememberTool } from '../journey/ResumeAfterActivation';
import { ResultList, useResultHistory } from '../TaskFlow';
import './workspace-pro.css';
import { Icon } from '../home/Icon';
import { Membership } from './Membership';
import { bindScanReturn, clearScanReturn, ScanHistory, useScans } from './ScanAccess';
import { deriveWorkspaceStatusModel, type ResumePackState, type WorkspaceResource } from './workspace-status';

const preview = process.env.NEXT_PUBLIC_PRO_PREVIEW === '1';
type Tab = 'membership' | 'reports' | 'tools' | 'resume' | 'growth' | 'coach' | 'jobs';
type PurchaseState = 'Paid' | 'Refunded' | 'Pending' | 'Failed' | 'Revoked';

function purchaseState(resource: WorkspaceResource): PurchaseState {
  if (resource.refundStatus === 'processing' || resource.refundStatus === 'pending') return 'Pending';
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
  if (state === 'active') return <div id="workspace-resume" role="tabpanel" aria-labelledby="workspace-tab-resume" className="workspace-tool-card"><div><span className="status-chip">Resume Direction Pack active</span><h2>Your private resume tools are ready</h2><p>Continue with ATS checking, evidence-led revisions, cover letters, interview practice, and your saved files.</p><p>Each pack includes 4 scans, 3 tailoring uses and 5 ATS exports. Your remaining credits are shown separately.</p></div><Link className="btn btn-primary" href="/ats-resume-checker">Open resume tools</Link></div>;
  if (state === 'activation_required') return <div id="workspace-resume" role="tabpanel" aria-labelledby="workspace-tab-resume" className="workspace-tool-card"><div><span className="status-chip">Activation required</span><h2>Activate your included Career Growth plan</h2><p>Your payment is confirmed. Use your ATS credits now. Activate your plan when you are ready for the private builders and interview tools.</p><ul><li>No additional payment</li><li>Your original assessment stays unchanged</li><li>Private tools unlock only after server-confirmed activation</li></ul></div><Link className="btn btn-primary" href="/growth">Activate included access</Link></div>;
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
const sections: Array<[Tab,string]> = preview ? [
  ['reports','My reports'],['resume','Resume scans'],['membership','Membership'],['tools','My tools'],
  ['growth','Growth plan'],['coach','Career coach'],['jobs','Job feed']
] : tabs;
const sectionIcons = {reports:'ClipboardDocumentCheck',resume:'MagnifyingGlass',membership:'User',tools:'AdjustmentsHorizontal',
  growth:'ChartPie',coach:'ChatBubbleLeftRight',jobs:'GlobeAmericas'} as const;
const sectionDescriptions = {
 reports: 'Review your matches and orders.',
 resume: 'Review your feedback or start a new scan.',
 membership: 'View credits and manage billing.',
 tools: 'Build an application or practice for an interview.',
 growth: 'Continue your plan and review your progress.',
 coach: 'Ask questions about a career result.',
 jobs: 'Browse openings related to your matches.',
};
const careerTools = [
  ['Resume Builder', 'Edit, download a free PDF or reopen saved versions.', '/workspace/resumes', null],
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
  if (access.reasonCode === 'ENTITLEMENT_INCONSISTENT') return {href: '/support', label: 'Contact support'};
  if (state === 'expired' || state === 'refunded') return {href: '/workspace?tab=reports', label: 'View purchase history'};
  if (state === 'temporarily_unavailable') return { href, label: 'Retry' };
  return { href: '/pricing', label: 'Review access' };
}
function accessExpiry(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

type VerifiedReportStatus = 'File expired' | 'Link unavailable' | 'Ready' | 'Generating' | 'Payment pending' | 'Refunded' | 'Needs attention';

function verifiedReportStatus(resource: WorkspaceResource): VerifiedReportStatus {
  if (resource.status === 'refunded' || resource.entitlement === 'revoked') return 'Refunded';
  if (!resource.assessmentId) return 'Link unavailable';
  if (resource.reportStatus === 'expired') return 'File expired';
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
  const initialTab: Tab = preview && requestedTab==='membership' ? 'membership' : requestedTab === 'tools' || requestedTab === 'resume' || requestedTab === 'growth' || requestedTab === 'coach' || requestedTab === 'jobs' ? requestedTab : 'reports';
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const oauthReturn = returnTo ? `/workspace?tab=${tab}&returnTo=${encodeURIComponent(returnTo)}` : tab === 'reports' ? '/workspace' : '/workspace?tab=' + tab + (searchParams?.get('open') === '1' ? '&open=1' : '');
  const history = useResultHistory(Boolean(session?.user));
  const scans = useScans(loaded && !error && (tab === 'resume' || (Boolean(session?.user) && preview && tab === 'membership')));
  const guestScans = tab==='resume' && scans?.v3 && scans.scans.length>0;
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
        const reportOrders = preview ? [] : nextResources.filter((resource) => resource.assessmentId && resource.plan === 'report' && resource.status === 'fulfilled' && resource.entitlement === 'active');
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
  const statusModel = deriveWorkspaceStatusModel(session?.access?.resumeDirectionPack, resources, accessSummary?.capabilities.careerGrowth?.state);
  const reportResources = statusModel.reports.visible;
  const resumePackState = statusModel.resumePack;

  const previous = history?.results || [];
  const describe = (id: string) => {
    const item = previous.find(r => r.id === id);
    return item ? item.title + ' · ' + new Date(item.date).toLocaleDateString('en-US') : 'Career test';
  };
  const latest = reportResources.find(r => r.reportStatus === 'ready' && r.status === 'fulfilled' && r.entitlement === 'active' && r.assessmentId);
  const recentFree = previous.filter(item => item.access === 'free' && !item.processing);
  const opening = searchParams?.get('open') === '1';
  const canceled = searchParams?.get('status') === 'cancel';
  useEffect(() => { if (canceled) clearScanReturn(); }, [canceled]);
  useEffect(() => {
    if (!opening || !loaded || error || !session?.user || !history || (tab !== 'coach' && tab !== 'jobs')) return;
    const eligible = history.results.filter(item => item.access !== 'free');
    if (eligible.length !== 1 || (tab === 'coach' && !eligible[0].coachRemaining)) return;
    window.location.replace((tab === 'coach' ? '/coach' : '/job-feed') + '?assessmentId=' + encodeURIComponent(eligible[0].id));
  }, [opening, loaded, error, session, history, tab]);

  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    url.searchParams.delete('open');
    url.searchParams.delete('checkout');
    url.hash = '';
    window.history.pushState(null, '', url.pathname + url.search);
  }

  async function startAddonCheckout(resource: WorkspaceResource) {
    if (!addonEligibility[resource.orderId]?.eligible || upgradeOrderId) return;
    bindScanReturn(resource.assessmentId);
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
    <main id="main" className={preview?"resume-main workspace-page member-desk":"resume-main workspace-page"}>
      <div className="shell workspace-composition">
        <aside className="workspace-sidebar">
          <h2>Workspace</h2>
          {preview&&session?.user&&<p className="desk-user">{session.user.name||'My account'}</p>}
          <div role="tablist" aria-label="Workspace sections">
            {sections.map(([key, label]) => <button id={`workspace-tab-${key}`} key={key} ref={tab === key ? activeTabRef : undefined} role="tab" aria-selected={tab === key} aria-controls={`workspace-${key}`} onKeyDown={event=>{
              const delta=event.key==='ArrowDown'||event.key==='ArrowRight'?1:event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:0;
              if(!delta)return;
              event.preventDefault();
              const next=sections[(sections.findIndex(([id])=>id===key)+delta+sections.length)%sections.length][0];
              selectTab(next);
              document.getElementById('workspace-tab-'+next)?.focus();
            }} onClick={() => selectTab(key)}>{preview&&<Icon name={sectionIcons[key]}/>}<span>{label}</span>{!preview&&<span aria-hidden="true">›</span>}</button>)}
          </div>
          <div className="workspace-sidebar-links"><Link href="/">Return to Home</Link><a href="mailto:support@aicareertest.work">Contact Support</a></div>
        </aside>
        <section className="workspace-content">
          <header className="workspace-page-heading">
            {!preview&&<p className="eyebrow">Private account workspace</p>}
            <h1>{preview ? sections.find(([key])=>key===tab)?.[1] : tab === 'reports' ? 'My Reports' : tabs.find(([key]) => key === tab)?.[1]}</h1>
            <p>{preview ? sectionDescriptions[tab] : tab === 'reports' ? 'Revisit a free result, open a report or check a purchase.' : tab === 'tools' ? 'Open private application and interview tools from one verified workspace.' : tab === 'resume' ? 'Private evidence-led diagnostics and traceable resume revisions.' : tab === 'growth' ? 'Turn an assessment direction into a private action plan you can revisit.' : tab === 'coach' ? 'Structured career questions require a verified eligible assessment.' : 'Curated opportunities require a verified eligible assessment and a live provider response.'}</p>
          </header>

          {preview&&loaded&&!error&&session?.user&&tab==='membership'&&<section id="workspace-membership" role="tabpanel" aria-labelledby="workspace-tab-membership">
            {scans?.unlimited&&<div className="pro-small">
              <div><strong>Unlimited free resume checks</strong><p>Compare jobs and recheck your edits anytime.</p></div>
              <Link className="btn btn-secondary" href="/ats-resume-checker">Check a resume</Link>
            </div>}
            {accessSummary?.atsReviewRequired?<p role="alert">Your previous pack needs review. Free scans are available. <Link href="/support">Contact support</Link></p>:<Membership/>}
            {accessSummary?.atsRemaining&&<div className="desk-balance"><h2>One-time credits</h2>
              <p>{accessSummary.atsRemaining.scans} scans · {accessSummary.atsRemaining.tailoring} tailoring {accessSummary.atsRemaining.tailoring===1?'use':'uses'} · {accessSummary.atsRemaining.exports} exports</p>
              <Link href="/workspace?tab=reports">View purchase history →</Link></div>}
          </section>}
          {searchParams?.get('status') === 'cancel' && <p role="status">Checkout canceled. You can review your orders below.</p>}
          {loaded && session?.user && !error && (tab === 'reports' || tab === 'resume') && accessSummary && <>
            {accessSummary.atsReviewRequired && <div className="task-panel"><strong>Some resume credits need review</strong><Link className="text-link" href="/support">Contact support</Link></div>}
            {tab === 'reports' && latest && <div className="task-panel latest-report"><div><p className="eyebrow">Latest career report</p>
                <h2>{describe(latest.assessmentId)}</h2></div>
                <Link className="btn btn-primary" href={'/results/' + encodeURIComponent(latest.assessmentId) + '#full-report'}>Continue reading</Link></div>}
            {!preview && accessSummary.atsRemaining && <section className="task-credits" aria-label="Remaining credits"><span className="task-credits-title">{preview?'One-time credits':'Remaining credits'}</span>
              <div><strong>{accessSummary.atsRemaining.scans}</strong>ATS scans</div>
              <div><strong>{accessSummary.atsRemaining.tailoring}</strong>Tailoring uses</div>
              <div><strong>{accessSummary.atsRemaining.exports}</strong>ATS exports</div>
            </section>}
            {accessSummary.expiresAt && !accessSummary.careerPro && <p>Plan {accessSummary.capabilities.careerGrowth?.state === 'expired' || accessSummary.reasonCode === 'EXPIRED' ? 'ended' : 'ends'} {accessExpiry(accessSummary.expiresAt)} (UTC)</p>}
          </>}
          {loaded && !error && session?.user && tab === 'resume' && <div id={preview?'workspace-resume':undefined} role={preview?'tabpanel':undefined} aria-labelledby={preview?'workspace-tab-resume':undefined}>
            <div className="workspace-tool-card"><div><h2>My resumes</h2><p>Continue a saved resume or start a new one.</p></div><Link className="btn btn-primary" href="/workspace/resumes">My resumes</Link><Link className="text-link" href="/workspace/resumes/new">New resume</Link></div>
            <ScanHistory access={scans}/>
            {scans?.v3 && !scans.review && <Membership compact={preview&&searchParams?.get('checkout')!=='return'}/>}</div>}
          {loaded && !error && session?.user && tab === 'jobs' && <Link className="text-link" href="/workspace/saved-jobs">View saved jobs</Link>}
          {loaded && !error && session?.user && tab === 'growth' && <Link className="text-link" href="/workspace/action-links">Manage linked practice tasks</Link>}
          {tab === 'tools' && <section id="workspace-tools" role="tabpanel" aria-labelledby="workspace-tab-tools">
            {!preview && <div id="career-toolkit" className="workspace-page-heading"><p className="eyebrow">Application and interview tools</p><h2>Career Toolkit</h2><p>Choose a tool to continue. If you need a resume or a plan first, start with the step shown below.</p></div>}
            {preview&&<div id="career-toolkit"/>}
            {accessSummary && (!preview||accessSummary.atsReviewRequired||accessSummary.reasonCode==='ENTITLEMENT_INCONSISTENT') && <article className="workspace-tool-card" aria-label="Verified entitlement summary"><div><span className="status-chip">{accessSummary.reasonCode === 'REPORT_ACTIVE' ? 'Report access' : accessSummary.reasonCode === 'EXPIRED' ? 'Plan expired' : accessSummary.reasonCode === 'REFUNDED' ? 'Refunded' : accessSummary.reasonCode === 'ENTITLEMENT_INCONSISTENT' ? 'Access needs review' : accessSummary.access === 'active' ? 'Active' : accessSummary.access === 'activation_required' ? 'Activation required' : 'No active pack'}</span><h2>Your verified access</h2><p>{accessSummary.careerPro ? 'Career Pro' : accessSummary.product === 'resume_direction_pack' ? 'Resume Direction Pack' : accessSummary.product === 'career_report' ? 'Full Career Report' : 'No paid product active'}{accessSummary.expiresAt ? ` · Plan · Valid until ${accessExpiry(accessSummary.expiresAt)}` : ''}</p>{accessSummary.assessmentId && <p>Assessment {accessSummary.assessmentId.slice(0, 8)} · server verified</p>}{accessSummary.atsReviewRequired && <p>Some ATS credits need review. <a href="mailto:support@aicareertest.work">Contact support</a>.</p>}{accessSummary.atsRemaining && <p>{accessSummary.careerPro ? 'Separate one-time balance' : 'ATS credits left'} · {accessSummary.atsRemaining.scans} scans · {accessSummary.atsRemaining.tailoring} tailoring {accessSummary.atsRemaining.tailoring===1?'use':'uses'} · {accessSummary.atsRemaining.exports} exports</p>}{typeof accessSummary.capabilities.careerCoach?.used === 'number' && <p>{accessSummary.capabilities.careerCoach.used}/{accessSummary.capabilities.careerCoach.limit ?? 5} sessions used</p>}</div>{accessSummary.access !== 'active' && accessSummary.reasonCode !== 'ENTITLEMENT_INCONSISTENT' && <Link className="btn btn-secondary" href={accessSummary.access === 'activation_required' ? '/growth' : '/pricing'}>{accessSummary.access === 'activation_required' ? 'Continue activation' : preview?'Compare plans':'Compare one-time access'}</Link>}</article>}
            <div className="journey-card-grid">
              {careerTools.map(([title, description, href, capabilityKey]) => {
                const verified = capabilityKey ? accessSummary?.capabilities[capabilityKey] : { state: 'available' as WorkspaceCapabilityState };
                const state = verified?.state ?? 'locked';
                const action = !capabilityKey
                  ? { href, label: `Open ${title}` }
                  : accessSummary
                    ? capabilityAction(title, href, state, accessSummary)
                    : { href, label: 'Sign in to continue' };
                const statusLabel = capabilityKey ? capabilityLabels[state] : 'Free resource';
                const isOpen = !capabilityKey || openCapabilityStates.has(state);
                return <article className={`journey-card${isOpen ? '' : ' workspace-locked'}`} key={href}>{statusLabel && <span className="status-chip">{statusLabel}</span>}<h3>{title}</h3><p>{description}</p>{verified?.prerequisite && <p>{verified.prerequisite}</p>}<Link className="btn btn-secondary" href={action.href} onClick={() => { if (action.href === '/growth') rememberTool(href); }}>{action.label}</Link></article>;
              })}
            </div>
          </section>}

          {!loaded && <div className="workspace-status-card" aria-live="polite"><div className="resume-spinner"/><h2>Verifying your workspace…</h2><p>Checking the current server session. No resources are shown until verification completes.</p></div>}
          {loaded && error && <div className="resume-alert resume-alert-error" role="alert"><strong>Workspace access could not be verified</strong><span>{error.message}</span><Link prefetch={false} className="btn btn-secondary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(oauthReturn)}`}>Sign in with Google</Link></div>}
          {loaded && !error && !session?.user && guestScans && <div id="workspace-resume">
            <ScanHistory access={scans}/>
            <Link prefetch={false} className="text-link" href={`/v1/auth/google/start?return_to=${encodeURIComponent(oauthReturn)}`}>Sign in to save these scans to your account</Link>
          </div>}
          {loaded && !error && !session?.user && tab==='resume' && scans===undefined && <p role="status">Finding your scans…</p>}
          {loaded && !error && !session?.user && !guestScans && (tab!=='resume' || scans!==undefined) && <div className="workspace-status-card"><h2>Sign in to restore owned resources</h2><p>Sign in to find your reports, saved resumes and remaining credits. Anonymous scans remain accessible only through their scan-owner key until linked to your account. You can also start with a free test or resume check.</p><Link prefetch={false} className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(oauthReturn)}`}>Sign in with Google</Link><div className="task-actions"><Link className="text-link" href="/test">Free career test</Link><Link className="text-link" href="/ats-resume-checker">Free resume check</Link></div></div>}

          {loaded && !error && session?.user && !preview && <section className="workspace-account-strip" aria-label="Verified account"><div><span>Signed in</span><h2>Welcome back{session.user.name ? `, ${session.user.name}` : ''}</h2></div><div><span>Career Coach</span><strong>{statusModel.coach.state === 'available' ? 'Available' : 'Requires active report'}</strong></div><div><span>Job Feed</span><strong>{statusModel.jobFeed.state === 'available' ? 'Available' : 'Requires eligible access'}</strong></div></section>}
          {loaded && !error && session?.user && tab === 'reports' && (
            <div id="workspace-reports" role="tabpanel" aria-labelledby="workspace-tab-reports" aria-live="polite">
              {history === null && <p role="status">Previous results could not be checked. Refresh to try again.</p>}
              {recentFree.length > 0 && <section><h2>Your free results</h2><ResultList items={recentFree}/><Link className="text-link" href="/test">Take another test</Link></section>}
              {resources.some(r => r.refundStatus && r.refundStatus !== 'none') && <details className="task-list"><summary>Refund history</summary>
                {resources.filter(r => r.refundStatus && r.refundStatus !== 'none').map(r => <p key={r.orderId}>{displayOrderReference(r.orderId)} · {r.refundStatus === 'refunded' ? 'Refund completed' : r.refundStatus === 'failed' ? 'Refund needs review' : 'Refund in progress'}</p>)}
                <Link href="/support" className="text-link">Purchase support</Link></details>}
              {reportResources.length ? reportResources.map((resource) => {
                const reportStatus = verifiedReportStatus(resource);
                const addon = resources
                  .filter((candidate) => candidate.plan === 'report_to_resume_addon' && candidate.originalOrderId === resource.orderId && candidate.assessmentId === resource.assessmentId)
                  .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
                const deliveryHref = `/results/${encodeURIComponent(resource.assessmentId)}#full-report`;
                const canRetry = reportStatus === 'Needs attention' && resource.status === 'fulfilled' && resource.entitlement === 'active';
                const unavailable = reportStatus === 'File expired' || reportStatus === 'Link unavailable';
                const actionLabel = unavailable ? 'Contact support' : reportStatus === 'Ready' ? 'View report' : canRetry ? 'Retry report' : reportStatus === 'Needs attention' ? 'Contact support' : null;
                const actionHref = unavailable || (reportStatus === 'Needs attention' && !canRetry) ? 'mailto:support@aicareertest.work' : deliveryHref;
                const statusCopy = reportStatus === 'File expired' ? 'The PDF retention period ended. Your order remains on file.'
                  : reportStatus === 'Link unavailable' ? 'This order needs a link review. Contact support before purchasing again.'
                  : reportStatus === 'Ready'
                  ? 'secure report available'
                  : reportStatus === 'Generating'
                    ? 'report generation is in progress'
                    : reportStatus === 'Payment pending'
                      ? 'payment is not yet fulfilled'
                      : reportStatus === 'Refunded'
                        ? 'access revoked after refund'
                        : 'open the delivery panel to retry';
                return (
                  <article id={addonEligibility[resource.orderId]?.eligible ? 'purchase-' + resource.assessmentId : undefined} className="workspace-tool-card" key={resource.orderId}>
                    <div><span className="status-chip">{reportStatus}</span><h2>Career report</h2><p>{resource.assessmentId ? describe(resource.assessmentId) : 'Order ' + resource.orderId.slice(0, 8)} · {statusCopy}</p>
                      {reportStatus === 'Ready' && resource.fileExpiresAt && <p>Download your PDF before {accessExpiry(resource.fileExpiresAt)} (UTC). Save a copy to keep it.</p>}
                      {addonEligibility[resource.orderId]?.eligible && <div className="workspace-addon-offer"><strong>Resume Direction Pack upgrade</strong><p>Pay $10 more within 30 days to add resume, cover letter, interview, negotiation, and ATS tools. Your total stays $19.99.</p>{addonEligibility[resource.orderId]?.expiresAt && <p>Upgrade by {new Date(addonEligibility[resource.orderId].expiresAt!).toUTCString()}. An existing plan extends to 90 days from its original start.</p>}{upgradeError[resource.orderId] && <p className="error" role="alert">{upgradeError[resource.orderId]}</p>}</div>}
                      <PurchaseDetails report={resource} addon={addon} accountEmail={session.user?.email} />
                    </div>
                    <div className="workspace-report-actions">
                      {actionLabel ? <Link className="btn btn-primary" href={actionHref}>{actionLabel}</Link> : reportStatus === 'Generating' ? <button className="btn btn-secondary" type="button" onClick={() => window.location.reload()}>Refresh status</button> : <button className="btn btn-secondary" onClick={() => window.location.reload()} aria-label="Check order status"><span>Payment pending</span> · Refresh</button>}
                      {addonEligibility[resource.orderId]?.eligible && <button className="btn btn-secondary" type="button" disabled={Boolean(upgradeOrderId)} onClick={() => void startAddonCheckout(resource)}>{upgradeOrderId === resource.orderId ? 'Opening secure checkout…' : 'Upgrade for $10'}</button>}
                    </div>
                  </article>
                );
              }) : recentFree.length ? null : preview ? <div className="workspace-status-card">
                <Icon name="ClipboardDocumentCheck"/><h2>Find your first matches</h2><p>Take the free test to see five career ideas. Your results will appear here.</p>
                <Link href="/test" className="btn btn-primary">Start free career test →</Link></div> : <EmptyReportState resumePackState={resumePackState} openResume={() => setTab('resume')} />}
              {preview&&!accessSummary?.atsReviewRequired&&<Membership compact/>}
            </div>
          )}
          {loaded && !error && session?.user && tab === 'resume' && !preview && !scans?.v3 && <ResumeDirectionState state={resumePackState} />}
          {loaded && !error && session?.user && tab === 'growth' && <div id="workspace-growth" role="tabpanel" aria-labelledby="workspace-tab-growth">{statusModel.growth.state === 'expired' ? <article className="workspace-tool-card"><div><h2>Your plan has ended</h2><p>You can still check your other purchases and remaining allowances.</p></div><Link className="btn btn-secondary" href="/growth">Check plan history</Link></article> : statusModel.growth.state === 'active' ? <article className="workspace-tool-card"><div><span className="status-chip">Private workspace available</span><h2>Continue with Career Growth</h2><p>Create or continue a private 30-day or 90-day plan from an eligible assessment direction.</p><ul><li>Private check-ins and weekly reviews</li><li>Milestones and approved progress sharing</li><li>Your original assessment stays unchanged</li></ul></div><Link className="btn btn-primary" href="/growth">Open Career Growth</Link></article> : statusModel.growth.state === 'activation_required' ? <article className="workspace-tool-card"><div><span className="status-chip">Activation required</span><h2>Activate Career Growth</h2><p>Your payment is confirmed. Choose an eligible assessment direction to start your included plan.</p><ul><li>No additional payment</li><li>Your original assessment stays unchanged</li><li>Access is confirmed by the server after activation</li></ul></div><Link className="btn btn-primary" href="/growth">Continue activation</Link></article> : <div className="workspace-tool-card workspace-locked"><div><span className="status-chip">Preview available</span><h2>Turn your career direction into an action plan</h2><p>Preview a 30-day or 90-day private plan with check-ins, weekly reviews, milestones, and revocable progress sharing.</p><ul>{!preview&&<li>No subscription or automatic renewal</li>}<li>Plan creation requires {preview?'an eligible report':'verified one-time access'}</li><li>Private notes are never included in shared cards</li></ul></div><div className="growth-form-actions"><Link className="btn btn-primary" href="/growth">Preview Career Growth</Link><Link className="btn btn-secondary" href="/test">Start a free assessment</Link></div></div>}</div>}
          {loaded && !error && session?.user && tab === 'coach' && <div id="workspace-coach" role="tabpanel" aria-labelledby="workspace-tab-coach">{statusModel.coach.state === 'available' ? statusModel.coach.resources.map((resource) => <article className="workspace-tool-card" key={resource.orderId}><div><span className="status-chip">{accessSummary?.careerPro?'Check your monthly allowance':'5 structured sessions per assessment'}</span><h2>Career Coach</h2><p>{describe(resource.assessmentId)}</p><p>{history && previous.find(item => item.id === resource.assessmentId)?.coachRemaining != null ? previous.find(item => item.id === resource.assessmentId)?.coachRemaining + ' sessions remaining' : 'Check session availability in Coach'}</p><p>Each private session includes an opening question, up to one clarification, structured guidance, and one follow-up. The model receives only mapped intent and restricted aggregate assessment signals.</p></div><Link className="btn btn-primary" href={`/coach?assessmentId=${encodeURIComponent(resource.assessmentId)}`}>Open Coach</Link></article>) : <div className="workspace-status-card workspace-locked"><span className="status-chip">Locked</span><h2>Career Coach requires an active report</h2><p>Purchase and generate a Full Career Report to unlock five structured Coach sessions for that assessment.</p><Link className="btn btn-secondary" href="/pricing">Review eligible access</Link></div>}</div>}
          {loaded && !error && session?.user && tab === 'jobs' && <div id="workspace-jobs" role="tabpanel" aria-labelledby="workspace-tab-jobs">{statusModel.jobFeed.state === 'available' ? statusModel.jobFeed.resources.map((resource) => <article className="workspace-tool-card" key={resource.assessmentId}><div><span className="status-chip">Provider availability applies</span><h2>Job Feed</h2><p>{describe(resource.assessmentId)}</p><p>View live provider listings selected from this assessment&apos;s top career matches.</p></div><Link className="btn btn-primary" href={`/job-feed?assessmentId=${encodeURIComponent(resource.assessmentId)}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`}>Open Job Feed</Link></article>) : <div className="workspace-status-card workspace-locked"><span className="status-chip">Locked</span><h2>Job Feed requires eligible access</h2><p>An active report or resume entitlement is required. Listings appear only after a verified provider response.</p><Link className="btn btn-secondary" href="/pricing">Review eligible access</Link></div>}</div>}
        </section>
      </div>
    </main>
  );
}
