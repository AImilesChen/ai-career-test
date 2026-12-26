'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { trackCareerEvent } from '@/lib/analytics';
import type { HistoryItem, ResultHistory } from '@/lib/continuation';
import { rememberScan } from './ScanAccess';
import { ScanIcon } from './ScanIcon';

type Option = HistoryItem & { original?: string; blocked?: string };
type Options = Omit<ResultHistory, 'results'> & { results: Option[] };
const workspace = '/workspace?tab=reports';

async function options(): Promise<Options> {
  const history = await api.history();
  const needsOrder = history.results.some(
    (item) => item.access === 'report' && item.upgradeUntil && !item.processing,
  );
  let orders: Array<{
    orderId: string;
    assessmentId: string;
    plan: string;
    status: string;
    entitlement: string;
  }> = [];
  if (needsOrder && history.signedIn) {
    const response = await fetch('/v1/workspace', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('Order lookup failed');
    orders = (await response.json()).resources;
  }
  const results = await Promise.all(
    history.results.map(async (item): Promise<Option> => {
      if (item.processing) return { ...item, blocked: 'An order for this result is still processing.' };
      if (item.access === 'resume')
        return { ...item, blocked: 'You already own this pack. Check access in your workspace.' };
      if (item.access === 'free') return item;
      if (item.access !== 'report') return { ...item, blocked: 'Please check your existing purchase.' };
      if (!item.upgradeUntil) return item;
      const order = orders.find(
        (o) =>
          o.assessmentId === item.id &&
          o.plan === 'report' &&
          o.entitlement === 'active' &&
          o.status === 'fulfilled',
      );
      if (order?.orderId && (await api.getAddonEligibility(item.id, order.orderId)).eligible === true)
        return { ...item, original: order.orderId };
      return { ...item, blocked: 'We could not confirm your upgrade. Check your report before paying.' };
    }),
  );
  return { signedIn: history.signedIn, results };
}

function label(option: Option) {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(option.date) ? option.date + 'T00:00:00' : option.date);
  return (
    option.title +
    (isNaN(date.getTime())
      ? ''
      : ' · ' + date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }))
  );
}

export function ScanPurchase({ id, close }: { id: string; close: () => void }) {
  const [history, setHistory] = useState<Options | null>();
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const pending = useRef(false);
  const key = useRef<{ id: string; value: string } | null>(null);
  useEffect(() => {
    let active = true;
    options()
      .then((value) => {
        if (!active) return;
        setSelected((value.results.find((r) => r.original) || value.results[0])?.id || '');
        setHistory(value);
      })
      .catch(() => {
        if (active) setHistory(null);
      });
    return () => {
      active = false;
    };
  }, []);
  const item = history?.results.find((r) => r.id === selected);
  const price = item?.original ? '$10' : '$19.99';
  const signIn =
    '/v1/auth/google/start?return_to=' +
    encodeURIComponent('/ats-resume-checker/scan/' + encodeURIComponent(id));
  const start = '/test?plan=resume&new=1';

  async function pay() {
    if (!item || item.blocked || !history?.signedIn || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const plan = item.original ? 'report_to_resume_addon' : 'resume';
      if (item.original && !(await api.getAddonEligibility(item.id, item.original)).eligible)
        throw new Error('Upgrade no longer available');
      if (!key.current || key.current.id !== item.id)
        key.current = {
          id: item.id,
          value: item.original ? 'addon-checkout:' + item.original : crypto.randomUUID(),
        };
      rememberScan(id, item.id);
      trackCareerEvent('checkout_start', { plan });
      const session = await api.createCheckout(plan, item.id, item.original, key.current.value);
      window.location.assign(session.url);
    } catch (error) {
      setFailure(
        error instanceof ApiError &&
          ['already_owned', 'upgrade_available', 'prior_checkout_processing'].includes(error.code)
          ? 'Check your existing order before continuing.'
          : 'Checkout could not be confirmed. Check your orders before trying again.',
      );
      pending.current = false;
      setBusy(false);
    }
  }

  if (!history)
    return (
      <>
        <h2 id="scan-dialog">Resume Direction Pack</h2>
        {history === null ? (
          <p role="alert">
            We couldn’t verify your results. <Link href={workspace}>Check my reports</Link>
          </p>
        ) : (
          <p role="status">Checking your results…</p>
        )}
      </>
    );
  if (confirm && item && !item.blocked)
    return (
      <>
        <h2 id="scan-dialog">Review order</h2>
        <div className="purchase">
          <div>
            <strong>Resume Direction Pack{item.original ? ' upgrade' : ''}</strong>
            <span>{label(item)}</span>
          </div>
          <button
            className="text"
            disabled={busy}
            onClick={() => {
              setConfirm(false);
              setFailure('');
            }}
          >
            Edit
          </button>
        </div>
        <div className="total">
          <div>
            Total today<span>Tax included · No renewal</span>
          </div>
          <b>{price}</b>
        </div>
        <details>
          <summary>
            Delivery &amp; refunds <ScanIcon name="ChevronDown" />
          </summary>
          <p>
            Delivery occurs when the report is available online. Final generation failures are refunded
            automatically. See the <Link href="/refund-policy">refund policy</Link>.
          </p>
        </details>
        {failure ? (
          <p role="alert">
            {failure} <Link href={workspace}>My reports</Link>
          </p>
        ) : history.signedIn ? (
          <button className="cta" disabled={busy} onClick={pay}>
            {busy ? 'Opening secure checkout…' : 'Continue to payment'}
            <ScanIcon name="LockClosed" />
          </button>
        ) : (
          <a
            className="cta"
            href={
              '/v1/auth/google/start?return_to=' +
              encodeURIComponent('/checkout?plan=resume&assessment_id=' + encodeURIComponent(item.id))
            }
            onClick={() => rememberScan(id, item.id)}
          >
            Sign in to continue <ScanIcon name="ArrowRight" />
          </a>
        )}
        <small className="safe">Secure checkout with Stripe</small>
      </>
    );
  return (
    <>
      <h2 id="scan-dialog">{item?.original ? 'Upgrade your report' : 'Resume Direction Pack'}</h2>
      {!item?.blocked && (
        <>
          <div className="cost">
            <b>{price}</b>
            <span>One-time · Tax included</span>
          </div>
          <div className="benefits">
            <span>
              <b>4</b>ATS scans
            </span>
            <span>
              <b>3</b>tailoring uses
            </span>
            <span>
              <b>5</b>PDF exports
            </span>
          </div>
          <details>
            <summary>
              All benefits <ScanIcon name="ChevronDown" />
            </summary>
            <p>
              {item?.original ? 'Your $9.99 report payment is credited.' : 'Includes a Full Career Report.'}{' '}
              Build resumes and cover letters. Activate your 90-day Career Growth plan for private career tools.
            </p>
          </details>
        </>
      )}
      {!!history.results.length && (
        <>
          <label htmlFor="scan-result">Career test for your report</label>
          <select id="scan-result" value={selected} onChange={(e) => setSelected(e.target.value)}>
            {history.results.map((r) => (
              <option key={r.id} value={r.id}>
                {label(r)}
                {r.original ? ' · $10 upgrade' : ''}
              </option>
            ))}
            <option value="">Take a new career test</option>
          </select>
        </>
      )}
      {item?.blocked ? (
        <p>
          {item.blocked} <Link href={workspace}>My reports</Link>
        </p>
      ) : item ? (
        <button className="cta" onClick={() => setConfirm(true)}>
          Review order <ScanIcon name="ArrowRight" />
        </button>
      ) : (
        <>
          <p>Take the free career test first to get your included report.</p>
          <Link href={start} className="cta" onClick={() => rememberScan(id)}>
            Take the free test <ScanIcon name="ArrowRight" />
          </Link>
        </>
      )}
      {!history.signedIn ? (
        <a className="text" href={signIn}>
          Already purchased? Sign in
        </a>
      ) : (
        <button className="text" onClick={close}>
          Back to results
        </button>
      )}
    </>
  );
}
