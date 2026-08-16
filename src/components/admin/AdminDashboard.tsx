'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';

type Overview = {
  generatedAt: string;
  summary: Record<string, number>;
  runtime: { appEnv: string | null; stripeMode: string; integrations: { status: string; missing: string[] }; resend: { status: string; domain: string | null; httpStatus?: number } };
  users: Array<Record<string, string | null>>;
  orders: Array<Record<string, string | number | null>>;
  reports: Array<Record<string, string | number | null>>;
  refunds: Array<Record<string, string | number | null>>;
};

const label = (value: string) => value.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
const date = (value: unknown) => value ? new Date(typeof value === 'number' ? value * 1000 : String(value)).toLocaleString() : '—';
const money = (amount: unknown, currency: unknown) => `${String(currency || 'usd').toUpperCase()} ${(Number(amount || 0) / 100).toFixed(2)}`;

function Status({ value }: { value: unknown }) {
  const text = String(value || 'unknown');
  const positive = ['active', 'fulfilled', 'ready', 'sent', 'refunded', 'configuration_ready', 'verified'].includes(text);
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${positive ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>{text}</span>;
}

export default function AdminDashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'error' | 'ready'>('loading');

  useEffect(() => {
    let active = true;
    fetch('/api/v1/admin/overview', { credentials: 'same-origin', cache: 'no-store' }).then(async (response) => {
      if (!active) return;
      if (response.status === 401) return setState('unauthenticated');
      if (response.status === 403) return setState('forbidden');
      if (!response.ok) return setState('error');
      setData(await response.json() as Overview);
      setState('ready');
    }).catch(() => active && setState('error'));
    return () => { active = false; };
  }, []);

  if (state === 'loading') return <main className="mx-auto max-w-6xl p-6"><p>Loading secure operations data…</p></main>;
  if (state === 'unauthenticated') return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Admin sign-in required</h1><p className="mt-3">Use the authorized Google account to continue.</p><Link className="mt-6 inline-flex rounded-lg bg-slate-950 px-5 py-3 text-white" href="/api/v1/auth/google/start?return_to=%2Fadmin">Continue with Google</Link></main>;
  if (state === 'forbidden') return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Access denied</h1><p className="mt-3">This account is not authorized for operations access.</p></main>;
  if (state === 'error' || !data) return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Admin data unavailable</h1><p className="mt-3">No changes were made. Try again later.</p></main>;

  return <main className="mx-auto max-w-7xl space-y-8 p-4 sm:p-6">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-slate-500">Read-only operations</p><h1 className="text-3xl font-bold text-slate-950">AI Career Test Admin</h1><p className="mt-2 text-sm text-slate-600">Updated {date(data.generatedAt)} · No actions or secret values are exposed.</p></header>

    <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
      {Object.entries(data.summary).map(([key, value]) => <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={key}><p className="text-xs text-slate-500">{label(key)}</p><p className="mt-1 text-2xl font-bold">{value}</p></article>)}
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-xl font-bold">Blog Publishing</h2>
      <p className="mt-2 text-sm text-slate-600">Open the existing CMS, create an article, or manage Blog roles.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link className="inline-flex min-h-11 items-center rounded-lg bg-slate-950 px-4 py-2 font-semibold text-white" href="/admin/blog">Open Blog CMS</Link>
        <Link className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-800" href="/admin/blog/posts/new">New article</Link>
        <Link className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-800" href="/admin/blog/access">Manage Blog Access</Link>
      </div>
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Runtime status</h2><div className="mt-4 grid gap-3 sm:grid-cols-3"><div><p className="text-xs text-slate-500">Environment</p><p>{data.runtime.appEnv || 'unknown'}</p></div><div><p className="text-xs text-slate-500">Stripe mode</p><Status value={data.runtime.stripeMode} /></div><div><p className="text-xs text-slate-500">Configuration</p><Status value={data.runtime.integrations.status} /></div><div><p className="text-xs text-slate-500">Resend domain</p><p>{data.runtime.resend.domain || 'not configured'}</p></div><div><p className="text-xs text-slate-500">Resend verification</p><Status value={data.runtime.resend.status} /></div></div>{data.runtime.integrations.missing.length > 0 && <p className="mt-4 text-sm text-amber-800">Missing configuration names: {data.runtime.integrations.missing.join(', ')}</p>}</section>

    <DataTable title="Recent registrations / logins" columns={['email', 'provider', 'createdAt', 'updatedAt']} rows={data.users} />
    <DataTable title="Recent orders / payments" columns={['id', 'email', 'plan', 'amount', 'status', 'entitlement', 'refundStatus', 'updatedAt']} rows={data.orders} />
    <DataTable title="Report / email delivery" columns={['id', 'orderId', 'status', 'deliveryStatus', 'deliveryError', 'attempts', 'updatedAt']} rows={data.reports} />
    <DataTable title="Refund queue" columns={['id', 'orderId', 'status', 'reason', 'attempts', 'lastError', 'updatedAt']} rows={data.refunds} />
  </main>;
}

const INITIAL_VISIBLE_ROWS = 7;
const ROW_INCREMENT = 10;

export function DataTable({ title, columns, rows }: { title: string; columns: string[]; rows: Array<Record<string, unknown>> }) {
  const [expanded, setExpanded] = useState(false);
  const [visibleRows, setVisibleRows] = useState(INITIAL_VISIBLE_ROWS);
  const contentId = useId();
  const shownRows = rows.slice(0, visibleRows);
  const remainingRows = Math.max(rows.length - visibleRows, 0);

  function toggleExpanded() {
    if (expanded) setVisibleRows(INITIAL_VISIBLE_ROWS);
    setExpanded((current) => !current);
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <h2>
      <button
        aria-controls={contentId}
        aria-expanded={expanded}
        className="flex min-h-11 w-full items-center justify-between gap-4 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        onClick={toggleExpanded}
        type="button"
      >
        <span>
          <span className="block text-xl font-bold">{title}</span>
          <span className="mt-1 block text-sm font-normal text-slate-500">{rows.length} {rows.length === 1 ? 'record' : 'records'}</span>
        </span>
        <span aria-hidden="true" className="text-2xl text-slate-500">{expanded ? '−' : '+'}</span>
      </button>
    </h2>

    <div className="mt-4" hidden={!expanded} id={contentId}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead><tr>{columns.map((column) => <th className="border-b p-3 text-xs uppercase text-slate-500" key={column}>{label(column)}</th>)}</tr></thead>
          <tbody>{rows.length === 0 ? <tr><td className="p-4 text-slate-500" colSpan={columns.length}>No records.</td></tr> : shownRows.map((row, index) => <tr className="border-b last:border-0" key={`${row.id || 'row'}-${index}`}>{columns.map((column) => <td className="whitespace-nowrap p-3" key={column}>{column === 'amount' ? money(row.amount, row.currency) : column.endsWith('At') ? date(row[column]) : ['status', 'entitlement', 'refundStatus', 'deliveryStatus'].includes(column) ? <Status value={row[column]} /> : String(row[column] ?? '—')}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {rows.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-sm text-slate-500">{remainingRows > 0 ? `Showing ${shownRows.length} of ${rows.length} records` : `Showing all ${rows.length} records`}</p>
        {remainingRows > 0 && <button className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" onClick={() => setVisibleRows((count) => count + ROW_INCREMENT)} type="button">Load {Math.min(remainingRows, ROW_INCREMENT)} more records</button>}
      </div>}
    </div>
  </section>;
}
