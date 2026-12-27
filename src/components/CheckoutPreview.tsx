'use client';
import { onBuilderPurchase } from './builder/return';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { trackCareerEvent } from '@/lib/analytics';
import { api, ApiError, type AssessmentResult, type Order } from '@/lib/api';
import { bindScanReturn, clearScanReturn, ScanReturn } from './resume/ScanAccess';
import { useResultHistory } from './TaskFlow';
import { purchaseAction, resultPath } from '@/lib/continuation';
import { PaidReportPanel } from '@/components/PaidReportPanel';

const plans = {
  report: { name: 'Full Career Report', price: '$9.99' },
  resume: { name: 'Resume Direction Pack', price: '$19.99' },
} as const;

const MAX_WEBHOOK_RACE_RETRIES = 24;

function purchaseSupportHref(order: Order) {
  const product = order.plan === 'report_to_resume_addon' ? 'Resume Direction Pack upgrade' : plans[order.plan].name;
  const subject = `Purchase support — ${order.id}`;
  const body = `Order reference: ${order.id}\nProduct: ${product}\nIssue or refund-review reason:\n\nDo not include passwords or payment card details.`;
  return `mailto:support@aicareertest.work?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function PurchaseHelp({ order }: { order: Order }) {
  return <div className="checkout-purchase-help"><strong>Need help with this purchase?</strong><span><Link href="/refund-policy">Review the Refund Policy</Link><a href={purchaseSupportHref(order)}>Contact Support</a></span></div>;
}

export function CheckoutPreview({
  initial,
  assessmentId,
  checkoutSessionId,
  returnStatus,
}: {
  initial: string;
  assessmentId: string;
  checkoutSessionId?: string;
  returnStatus?: string;
}) {
  const valid = initial === 'resume' ? 'resume' : 'report';
  const [plan, setPlan] = useState<keyof typeof plans>(valid);
  const history = useResultHistory(!checkoutSessionId && Boolean(assessmentId));
  const existing = history?.results.find(item => item.id === assessmentId);
  const action = existing && purchaseAction(existing, plan);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [order, setOrder] = useState<Order | null>(null);
  const [assessmentPreview, setAssessmentPreview] = useState<AssessmentResult | null>(null);
  const [addonEligible, setAddonEligible] = useState(false);
  const [ownedPlan, setOwnedPlan] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [message, setMessage] = useState(returnStatus === 'cancel' ? 'Checkout was cancelled. No entitlement was created by this page.' : '');
  const requestGeneration = useRef(0);
  const requestedReport = useRef<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function refreshOrder(targetSession = checkoutSessionId, generation = requestGeneration.current, missingOrderRetries = 0) {
    if (!targetSession || requestGeneration.current !== generation) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
    setState('loading');
    setMessage('Verifying payment and webhook status with the secure service…');
    try {
      const verified = await api.getOrderByCheckoutSession(targetSession);
      if (requestGeneration.current !== generation) return;
      setOrder(verified);
      if (verified.status === 'paid' && verified.entitlement === 'active' && verified.assessmentId &&
          (verified.plan === 'report' || verified.plan === 'resume') && requestedReport.current !== verified.id) {
        requestedReport.current = verified.id;
        // Keep polling the server for fulfillment. The scheduled worker handles closed tabs.
        void api.startPaidReport(targetSession).catch(() => undefined);
      }
      trackCareerEvent('checkout_return', { plan: verified.plan, state: verified.status });
      if ((verified.plan === 'report' || verified.plan === 'resume') && verified.status === 'fulfilled' && verified.assessmentId) {
        if (verified.plan === 'report' && verified.entitlement === 'active') onBuilderPurchase();
        const [eligibility, preview] = await Promise.all([
          verified.plan === 'report' ? api.getAddonEligibility(verified.assessmentId, verified.id).catch(() => ({ eligible: false })) : Promise.resolve({ eligible: false }),
          api.getAssessment(verified.assessmentId).catch(() => null),
        ]);
        if (requestGeneration.current !== generation) return;
        setAddonEligible(eligibility.eligible);
        setAssessmentPreview(preview);
      } else {
        setAddonEligible(false);
        setAssessmentPreview(null);
      }
      setMessage('');
      setState('idle');
      if (!['fulfilled', 'refunded', 'failed'].includes(verified.status)) {
        pollTimer.current = setTimeout(() => void refreshOrder(targetSession, generation), 2500);
      }
    } catch (error) {
      if (requestGeneration.current !== generation) return;
      if (error instanceof ApiError && error.status === 404 && returnStatus === 'success') {
        if (missingOrderRetries >= MAX_WEBHOOK_RACE_RETRIES) {
          setState('failed');
          setMessage('Secure confirmation is taking longer than expected. Refresh the verified order status to try again.');
          return;
        }
        setState('loading');
        setMessage('Payment returned successfully. Waiting for secure webhook confirmation…');
        pollTimer.current = setTimeout(() => void refreshOrder(targetSession, generation, missingOrderRetries + 1), 2500);
        return;
      }
      setState('failed');
      if (error instanceof ApiError && error.status === 401) {
        setAuthRequired(true);
        setMessage('Sign in to check your purchase in My Reports.');
      } else setMessage(error instanceof Error ? error.message : 'Order status could not be verified.');
    }
  }

  useEffect(() => {
    const generation = requestGeneration.current + 1;
    requestGeneration.current = generation;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
    setOrder(null);
    setAuthRequired(false);
    setAssessmentPreview(null);
    setAddonEligible(false);
    if (returnStatus === 'cancel') clearScanReturn();
    if (checkoutSessionId) void refreshOrder(checkoutSessionId, generation);
    else if (returnStatus === 'success') {
      setState('failed');
      setMessage('The checkout return is missing a session reference. No paid state is assumed.');
    }
    return () => {
      if (requestGeneration.current === generation) requestGeneration.current += 1;
      if (pollTimer.current) clearTimeout(pollTimer.current);
      pollTimer.current = null;
    };
    // The session reference only identifies the lookup; the backend remains authoritative.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutSessionId, returnStatus]);

  async function continueToPayment() {
    if (!assessmentId) {
      setState('failed');
      setMessage('Complete the career test before purchasing a paid option.');
      return;
    }
    setState('loading');
    setAuthRequired(false);
    setOwnedPlan(null);
    setMessage('');
    if (plan === 'resume') bindScanReturn(assessmentId);
    else clearScanReturn();
    trackCareerEvent('checkout_start', { plan });
    try {
      const checkout = await api.createCheckout(plan, assessmentId);
      window.location.assign(checkout.url);
    } catch (error) {
      setState('failed');
      if (error instanceof ApiError && error.status === 401) {
        setAuthRequired(true);
        setMessage('Sign in with Google before starting secure checkout.');
      } else if (error instanceof ApiError && ['already_owned', 'upgrade_available'].includes(error.code)) {
        setOwnedPlan(plan);
        setMessage(error.message);
      } else if (error instanceof ApiError && error.code === 'prior_checkout_processing') {
        setOwnedPlan(plan);
        setMessage('Payment is being confirmed. Check your order before trying again.');
      } else if (error instanceof ApiError && error.status === 403) {
        setMessage('This assessment does not belong to your session. Start a new test before checkout.');
      } else {
        setMessage(error instanceof Error ? error.message : 'Secure checkout is unavailable.');
      }
    }
  }

  async function addResumeDirection() {
    if (!order?.assessmentId) return;
    setState('loading');
    setMessage('');
    trackCareerEvent('checkout_start', { plan: 'report_to_resume_addon' });
    try {
      const checkout = await api.createCheckout('report_to_resume_addon', order.assessmentId, order.id, `addon-checkout:${order.id}`);
      window.location.assign(checkout.url);
    } catch (error) {
      setState('failed');
      setMessage(error instanceof Error ? error.message : 'Add-on checkout is unavailable.');
    }
  }

  const resumeOrder = order?.plan === 'resume' || order?.plan === 'report_to_resume_addon';
  const checkoutReturnParams = new URLSearchParams({ plan, assessment_id: assessmentId });
  const googleSignInHref = `/v1/auth/google/start?return_to=${encodeURIComponent(`/checkout?${checkoutReturnParams.toString()}`)}`;
  const orderCopy = order
    ? order.status === 'fulfilled'
      ? resumeOrder
        ? 'Payment and entitlement are confirmed. Your Resume Direction Pack is active. Activate the included 90-day Career Growth plan before using its private application and interview tools.'
        : 'Payment and entitlement are confirmed. Your report is available from your result page.'
      : order.status === 'refunded'
        ? 'This order was refunded and its entitlement is revoked.'
        : order.status === 'failed'
          ? 'Payment failed. No active entitlement was granted.'
          : order.status === 'paid'
            ? resumeOrder
              ? 'Payment is confirmed. Resume Direction Pack fulfillment is still processing.'
              : 'Payment is confirmed. Report fulfillment is still processing.'
            : 'The webhook-backed order is still processing. Refresh before expecting access.'
    : '';

  const addonDelivered = returnStatus === 'success'
    && order?.plan === 'report_to_resume_addon'
    && order.status === 'fulfilled'
    && order.entitlement === 'active'
    && Boolean(order.assessmentId);

  const deliveredReport = (order?.plan === 'report' || order?.plan === 'resume')
    && order.status === 'fulfilled'
    && order.entitlement === 'active'
    && Boolean(order.assessmentId);

  if (addonDelivered && order?.assessmentId) {
    const reportHref = `/results/${encodeURIComponent(order.assessmentId)}#full-report`;
    const activeGrowth = order.growth?.state === 'active' ? order.growth : null;
    const growthStatus = activeGrowth
      ? `Active until ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${activeGrowth.expiresLocalDate}T00:00:00Z`))}`
      : '90-day plan included · Ready to activate';
    const growthHref = activeGrowth ? `/growth/plans/${encodeURIComponent(activeGrowth.planId)}` : '/growth';
    return (
      <div className="checkout-delivery">
        <section className="checkout-delivery-hero" aria-labelledby="upgrade-title">
          <span className="status-chip">Upgrade complete · Access active</span>
          <p className="eyebrow">Your upgrade is complete</p>
          <h1 id="upgrade-title">Your Resume Direction Pack is active</h1>
          <p className="muted">You paid only the $10 upgrade today. Together with your Full Career Report purchase, your current package total is $19.99.</p>
          <p className="status-chip">{growthStatus}</p>
          <div className="checkout-delivery-actions">
            <ScanReturn assessment={order.assessmentId}/>
            <Link className="btn btn-primary" href={growthHref}>{activeGrowth ? 'Open my plan' : 'Activate included 90-day plan'}</Link>
            <Link className="btn btn-secondary" href="/workspace/resumes/new">Build my resume</Link>
            <Link className="text-link" href={reportHref}>View my report</Link>
          </div>
          <PurchaseHelp order={order} />
          {!activeGrowth ? <p className="muted">Included with your Resume Direction Pack. No additional payment required.</p> : null}
        </section>

        <section className="panel order-summary" aria-labelledby="upgrade-summary-title">
          <p className="eyebrow">Upgrade summary</p>
          <h2 id="upgrade-summary-title">Resume Direction Pack</h2>
          <div className="summary-line"><span>Full Career Report</span><strong>$9.99</strong></div>
          <div className="summary-line"><span>Paid today</span><strong>$10.00</strong></div>
          <div className="summary-line"><span>Tax</span><span>Included</span></div>
          <div className="summary-line total"><span>Current package total</span><strong>$19.99</strong></div>
          <p className="muted">One-time purchase. No automatic renewal.</p>
        </section>

        <section className="checkout-delivery-next" aria-labelledby="included-access-title">
          <div>
            <p className="eyebrow">Included access</p>
            <h2 id="included-access-title">What your upgrade adds</h2>
            <ul>
              <li>4 complete ATS scans</li>
              <li>3 resume tailoring uses</li>

              <li>5 ATS PDF exports</li>
              <li>90-day Career Growth plan with private application, interview, and Negotiation Planner tools</li>
            </ul>
          </div>
        </section>
      </div>
    );
  }

  if (deliveredReport && order?.assessmentId) {
    const directPack = order.plan === 'resume';
    const reportHref = `/results/${encodeURIComponent(order.assessmentId)}#full-report`;
    const limited = assessmentPreview?.scoring?.responseQuality === 'limited';
    const topMatches = assessmentPreview?.scoring?.careerMatches?.slice(0, 2) ?? [];
    return (
      <div className="checkout-delivery">
        <section className="checkout-delivery-hero" aria-labelledby="delivery-title">
          <span className="status-chip">Payment confirmed · Access active</span>
          <p className="eyebrow">Your purchase is complete</p>
          <h1 id="delivery-title">{directPack ? 'Your Resume Direction Pack and Full Career Report are ready' : 'Your Full Career Report is ready'}</h1>
          <p className="muted">Your full report and secure PDF are ready from your completed assessment. Open the full report now, download it securely, or return to it later from My Reports.</p>
          <div className="checkout-delivery-actions">
            {directPack && <ScanReturn assessment={order.assessmentId}/>}
            <Link className="btn btn-primary" href={reportHref}>View my full report</Link>
            <Link className="btn btn-secondary" href="/workspace?tab=reports">Find it later in My Reports</Link>
            {!directPack && <><Link className="text-link" href={'/coach?assessmentId=' + encodeURIComponent(order.assessmentId)}>Career Coach</Link>
              <Link className="text-link" href={'/job-feed?assessmentId=' + encodeURIComponent(order.assessmentId)}>Explore matched jobs</Link></>}
            {directPack ? <Link className="text-link" href="/growth">Activate included 90-day plan</Link> : null}
          </div>
          <PurchaseHelp order={order} />
        </section>

        {assessmentPreview && (
          <section className="checkout-report-preview" aria-labelledby="preview-title">
            <div>
              <p className="eyebrow">A quick preview</p>
              <h2 id="preview-title">{limited ? 'Unranked examples to explore' : 'Your strongest signal: ' + assessmentPreview.strongest}</h2>
              <p className="muted">The full report explains why these directions fit and turns them into practical next steps.</p>
            </div>
            <div className="checkout-preview-matches">
              {topMatches.map((match) => (
                <article key={match.title}>
                  <strong>{match.title}</strong>
                  {!limited && typeof match.matchScore === 'number' && <span>{match.matchScore}{assessmentPreview.scoring.catalogVersion ? '/100 fit' : '% fit'}</span>}
                </article>
              ))}
            </div>
          </section>
        )}

        <div className="checkout-report-delivery">
          <PaidReportPanel assessmentId={order.assessmentId} autoStart />
        </div>

        {!directPack && process.env.NEXT_PUBLIC_PRO_PREVIEW==='1' && <Link className="btn btn-secondary" href="/workspace?tab=membership">Check Career Pro pricing</Link>}
        {!directPack && process.env.NEXT_PUBLIC_PRO_PREVIEW!=='1' && addonEligible && (
          <section className="checkout-delivery-next">
            <div>
              <p className="eyebrow">Optional next step</p>
              <h2>Upgrade to Resume Direction Pack — $10</h2>
              <p className="muted">Add 4 complete ATS scans, 3 tailoring uses, and 5 ATS exports to this assessment within 30 days. Each scan can use a different resume and an optional job description. Your total across both purchases stays $19.99. Activate the included 90-day Career Growth plan to use the private builders, interview tools, and Negotiation Planner. This does not add another report or another Career Coach quota.</p>
            </div>
            <button className="btn btn-secondary" type="button" disabled={state === 'loading'} onClick={addResumeDirection}>Upgrade to Resume Direction Pack — $10</button>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="checkout-grid">
      <section>
        <h1>Review your purchase option</h1>
        {order && (
          <div className="notice" role="status">
            <strong>Verified order status: {order.status}</strong>
            <p>{orderCopy}</p>
            <p>Entitlement: {order.entitlement}</p>
          </div>
        )}
        {order?.assessmentId && order.status === 'fulfilled' && !resumeOrder && (
          <p><a className="btn btn-primary" href={`/results/${encodeURIComponent(order.assessmentId)}`}>Open your report</a></p>
        )}
        {order?.assessmentId && order.status === 'fulfilled' && resumeOrder && (
          <p><Link className="btn btn-primary" href="/growth">Activate your 90-day plan</Link></p>
        )}
        {process.env.NEXT_PUBLIC_PRO_PREVIEW!=='1' && addonEligible && (
          <div className="notice">
            <strong>Upgrade to Resume Direction Pack — $10</strong>
            <p>Add 4 complete ATS scans, 3 tailoring uses, and 5 ATS exports to this assessment within 30 days. Each scan can use a different resume and an optional job description. Your total across both purchases stays $19.99. Activate the included 90-day Career Growth plan to use the private builders, interview tools, and Negotiation Planner. This does not add another report or another Career Coach quota.</p>
            <button className="btn btn-secondary" disabled={state === 'loading'} onClick={addResumeDirection}>Upgrade to Resume Direction Pack — $10</button>
          </div>
        )}
        {assessmentId && !checkoutSessionId && <p><Link className="text-link" href={resultPath(assessmentId, plan)}>Back to my result</Link></p>}
        <div className="choice-list" role="radiogroup" aria-label="Report option">
          {Object.entries(plans).map(([id, selectedPlan]) => (
            <label className={`choice ${plan === id ? 'selected' : ''}`} key={id}>
              <input type="radio" name="checkout-plan" checked={plan === id} onChange={() => setPlan(id as keyof typeof plans)} />
              <span>{selectedPlan.name}</span><strong>{selectedPlan.price}</strong>
            </label>
          ))}
        </div>
        <div className="notice"><strong>Stripe secure checkout</strong><p>Payment starts only after the service creates a provider-hosted checkout session. Card details are never collected on this page. URL parameters never grant paid access.</p><p>One-time purchase with no automatic renewal. Once the report is generated and available online, the digital service is considered delivered; not downloading the PDF does not by itself make it undelivered. Final generation failures are refunded automatically. Other requests are reviewed under the <Link href="/refund-policy">Refund Policy</Link>.</p></div>
        {message && <p role="alert" className="error">{message}</p>}
        {checkoutSessionId && authRequired ? (
          <a className="btn btn-primary" href={'/v1/auth/google/start?return_to=' + encodeURIComponent('/workspace?tab=reports')}>Sign in to check my order</a>
        ) : checkoutSessionId ? (
          <button className="btn btn-secondary" disabled={state === 'loading'} onClick={() => void refreshOrder()}>{state === 'loading' ? 'Verifying…' : 'Refresh verified order status'}</button>
        ) : returnStatus === 'success' ? (
          <Link className="btn btn-primary" href="/workspace?tab=reports">Check order status</Link>
        ) : !assessmentId ? (
          <Link className="btn btn-primary" href={'/test?plan=' + plan}>Choose a result</Link>
        ) : action ? (
          <Link className="btn btn-primary" href={action.href}>{action.label}</Link>
        ) : history && !history.signedIn ? (
          <a className="btn btn-primary" href={googleSignInHref}>Sign in to continue</a>
        ) : history && !existing ? (
          <Link className="btn btn-primary" href={'/test?plan=' + plan}>Choose an available result</Link>
        ) : ownedPlan === plan ? (
          <Link className="btn btn-primary" href="/workspace?tab=reports">Open My Reports</Link>
        ) : authRequired ? (
          <Link className="btn btn-primary" href={googleSignInHref}>Sign in with Google to continue</Link>
        ) : (
          <button className="btn btn-primary" disabled={state === 'loading'} onClick={continueToPayment}>{state === 'loading' ? 'Opening secure checkout…' : state === 'failed' ? 'Try secure checkout again' : 'Continue to secure checkout'}</button>
        )}
      </section>
      <aside className="panel order-summary"><p className="eyebrow">Order summary</p><h2>{plans[plan].name}</h2><div className="summary-line"><span>{plan === 'resume' ? 'Private toolkit' : 'Digital report'}</span><strong>{plans[plan].price}</strong></div><div className="summary-line"><span>Tax</span><span>Included</span></div><div className="summary-line total"><span>Total</span><strong>{plans[plan].price}</strong></div><p className="muted">One-time purchase. No automatic renewal.</p></aside>
    </div>
  );
}
