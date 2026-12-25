'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

type SavedJob = { id: string; targetId: string | null; title: string; company: string; location: string; providerUrl: string | null; postedAt: string | null; applicationStatus: string };
const options = ['saved', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn'];
const labels: Record<string, string> = { saved: 'Saved', applied: 'Applied', interviewing: 'Interviewing', offer: 'Offer', rejected: 'Rejected', withdrawn: 'Withdrawn' };
function csrf() { return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || ''); }

export function SavedJobsClient() {
  const [items, setItems] = useState<SavedJob[] | null>(null);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { fetch('/v1/job-feed/saved', { credentials: 'same-origin' }).then(async (response) => { if (response.status === 401) setRequiresLogin(true); if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to view Saved Jobs.' : 'Saved Jobs could not be loaded.'); return response.json(); }).then((value) => setItems(value.items)).catch((caught) => setError(caught.message)); }, []);
  async function change(item: SavedJob, applicationStatus: string) {
    setError('');
    const response = await fetch(`/v1/job-feed/saved/${encodeURIComponent(item.id)}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf() }, body: JSON.stringify({ applicationStatus }) });
    if (!response.ok) { setError('Application status was not saved.'); return; }
    const value = await response.json(); setItems((current) => current?.map((entry) => entry.id === item.id ? value.item : entry) || []);
  }
  return <main id="main" className="section"><div className="shell"><header className="job-feed-intro"><div><p className="eyebrow">Private job workspace</p><h1>Saved Jobs</h1><p>Track your next step and open job-specific career tools.</p></div><Link className="btn btn-secondary" href="/workspace">Back to workspace</Link></header>{error && <p role="alert" className="error">{error}</p>}{requiresLogin && <a className="btn btn-primary" href={'/v1/auth/google/start?return_to=' + encodeURIComponent('/workspace/saved-jobs')}>Sign in to continue</a>}{items === null && !error && <p role="status">Loading saved jobs…</p>}{items?.length === 0 && <section className="workspace-status-card" role="status" aria-labelledby="saved-jobs-empty-title"><h2 id="saved-jobs-empty-title">No saved jobs yet</h2><p>Save a verified listing to compare roles, track each application, and reopen job-specific tools from one place.</p><Link className="btn btn-primary" href="/job-feed">Browse Job Feed</Link></section>}<section className="job-feed-list">{items?.map((item) => <article className="job-feed-card" key={item.id}><div className="job-feed-card-copy"><span className="status-chip">{labels[item.applicationStatus] || 'Saved'}</span><h2>{item.title}</h2><p className="job-feed-card-meta"><strong>{item.company}</strong><span>{item.location}</span></p><label>Application status for {item.title}<select aria-label={`Application status for ${item.title}`} value={item.applicationStatus} onChange={(event) => void change(item, event.target.value)}>{options.map((option) => <option value={option} key={option}>{labels[option]}</option>)}</select></label>{item.targetId && <div className="practice-actions"><Link href={`/workspace/resumes/new?target=${encodeURIComponent(item.targetId)}`}>Tailor resume</Link><Link href={`/workspace/interview-practice/new?target=${encodeURIComponent(item.targetId)}`}>Practice interview</Link><Link href={`/ats-resume-checker?target=${encodeURIComponent(item.targetId)}`}>ATS check</Link></div>}</div>{item.providerUrl && <a className="btn btn-primary" href={item.providerUrl} target="_blank" rel="noopener noreferrer">Open listing</a>}</article>)}</section></div></main>;
}
