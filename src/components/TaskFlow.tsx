'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { paidOption, purchaseAction, resultPath, type HistoryItem, type PaidOption, type ResultHistory } from '@/lib/continuation';
import { clearScanReturn } from './resume/ScanAccess';
import { TestFlow } from './TestFlow';

export function useResultHistory(enabled = true) {
  const [history, setHistory] = useState<ResultHistory | null>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      try {
        const current = await api.history();
        if (active) setHistory(current);
      } catch { if (active) setHistory(null); }
    })();
    return () => { active = false; };
  }, [enabled]);
  return history;
}

export function ResultList({items, plan}: {items: HistoryItem[]; plan?: PaidOption}) {
  return <div className="task-list">{items.map(item => {
    const action = plan ? purchaseAction(item, plan) : null;
    return <article className="task-row" key={item.id}>
      <div><strong>{item.title}</strong><small>{new Date(item.date).toLocaleString('en-US', {dateStyle: 'medium', timeStyle: 'short'})} · {item.access === 'free' ? 'Free result' : item.access === 'report' ? 'Full report' : 'Resume Direction Pack'}</small></div>
      <Link className="btn btn-secondary" href={action?.href || resultPath(item.id, plan)}>{action?.label || (plan ? 'Use this result' : 'View result')}</Link>
    </article>;
  })}</div>;
}

export function StartFromPlan({option, fresh=false}: {option: string; fresh?:boolean}) {
  const plan = paidOption(option);
  const history = useResultHistory(Boolean(plan) && !fresh);
  const [newTest, setNewTest] = useState(fresh);
  if (!plan || newTest || history?.results.length === 0) return <TestFlow plan={plan} offerSignIn={!history?.signedIn && !newTest}/>;
  return <main id="main" className="section"><div className="shell prose">
    <p className="eyebrow">{plan === 'resume' ? 'Resume Direction Pack' : 'Full Career Report'}</p>
    {history === undefined ? <p role="status">Checking for previous results…</p> : <>
      <h1>{history ? 'Choose a career test result' : 'We couldn’t check your results'}</h1>
      <p>Select a result to review your options. You can also take a new test for free.</p>
      {history ? <ResultList items={history.results} plan={plan}/> : <Link href="/workspace?tab=reports">Check my reports</Link>}
      <button className="btn btn-primary" onClick={() => setNewTest(true)}>Take a new test</button>
    </>}
  </div></main>;
}

export function PlanChoice({id, plan}: {id: string; plan: PaidOption}) {
  const history = useResultHistory();
  const item = history?.results.find(entry => entry.id === id);
  const action = item && purchaseAction(item, plan);
  return <aside className="task-panel" aria-label="Selected option">
    <div><p className="eyebrow">{action ? 'Your purchase' : 'Your selection'}</p>
      <h2>{plan === 'resume' ? 'Resume Direction Pack · $19.99' : 'Full Career Report · $9.99'}</h2>
      <p>{action ? 'Check your existing access for this result.' : 'Your results are free to read. Review the one-time price before you pay.'}</p>
    </div>
    <div className="task-actions">
      <Link className="btn btn-primary" href={action?.href || '/checkout?plan=' + plan + '&assessment_id=' + encodeURIComponent(id)}>{action?.label || 'Review order'}</Link>
      <Link className="text-link" href={'/pricing?assessment_id=' + encodeURIComponent(id)}>Change option</Link>
      <Link className="text-link" onClick={clearScanReturn} href={resultPath(id)}>Stay with free results</Link>
    </div>
  </aside>;
}
