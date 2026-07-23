'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError, api, type Session } from '@/lib/api';

type Tab = 'reports' | 'resume' | 'coach' | 'jobs';
const tabs: Array<[Tab, string]> = [['reports', 'Career Reports'], ['resume', 'Resume Direction'], ['coach', 'Career Coach'], ['jobs', 'Job Feed']];

export function ResumeWorkspace() {
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [tab, setTab] = useState<Tab>('reports');
  useEffect(() => {
    api.getSession().then((value) => { setSession(value); setError(null); }).catch((caught) => setError(caught instanceof ApiError ? caught : new ApiError('Session verification failed.', 0, 'network_error'))).finally(() => setLoaded(true));
  }, []);

  return (
    <main id="main" className="resume-main workspace-page">
      <div className="shell workspace-composition">
        <aside className="workspace-sidebar">
          <h2>Workspace</h2>
          <div role="tablist" aria-label="Workspace sections">
            {tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} aria-controls={`workspace-${key}`} onClick={() => setTab(key)}><span>{label}</span><span aria-hidden="true">›</span></button>)}
          </div>
          <div className="workspace-sidebar-links"><Link href="/">Return to Home</Link><a href="mailto:support@aicareertest.work">Contact Support</a></div>
        </aside>
        <section className="workspace-content">
          <header className="workspace-page-heading">
            <p className="eyebrow">Private account workspace</p>
            <h1>{tab === 'reports' ? 'My Reports' : tabs.find(([key]) => key === tab)?.[1]}</h1>
            <p>{tab === 'reports' ? 'View resources only after ownership and entitlement are verified.' : tab === 'resume' ? 'Private evidence-led diagnostics and traceable resume revisions.' : tab === 'coach' ? 'Structured career questions require a verified eligible assessment.' : 'Curated opportunities require a verified eligible assessment and a live provider response.'}</p>
          </header>

          {!loaded && <div className="workspace-status-card" aria-live="polite"><div className="resume-spinner"/><h2>Verifying your workspace…</h2><p>Checking the current server session. No resources are shown until verification completes.</p></div>}
          {loaded && error && <div className="resume-alert resume-alert-error" role="alert"><strong>Workspace access could not be verified</strong><span>{error.message}</span><Link className="btn btn-secondary" href="/v1/auth/google/start?return_to=%2Fworkspace">Sign in with Google</Link></div>}
          {loaded && !error && !session?.user && <div className="workspace-status-card"><h2>Sign in to restore owned resources</h2><p>Google OAuth returns you here. Anonymous scans remain accessible only through their scan-owner key.</p><Link className="btn btn-primary" href="/v1/auth/google/start?return_to=%2Fworkspace">Sign in with Google</Link></div>}

          {loaded && !error && session?.user && <section className="workspace-account-strip" aria-label="Verified account"><div><span>Signed in</span><h2>Welcome back{session.user.name ? `, ${session.user.name}` : ''}</h2></div><div><span>Career Coach</span><strong>Requires verified entitlement</strong></div><div><span>Job Feed</span><strong>Requires verified entitlement</strong></div></section>}
          {loaded && !error && session?.user && tab === 'reports' && <div id="workspace-reports" role="tabpanel" className="workspace-status-card"><span className="workspace-empty-icon" aria-hidden="true">◎</span><h2>No report list is available</h2><p>This frontend has no verified report-list endpoint, so it will not invent report history. Open a report from its owned result link, or begin a new assessment.</p><Link className="btn btn-primary" href="/test">Start a new assessment</Link></div>}
          {loaded && !error && session?.user && tab === 'resume' && <div id="workspace-resume" role="tabpanel" className="workspace-tool-card"><div><span className="status-chip">Private processing</span><h2>ATS Resume Checker</h2><p>Upload PDF or DOCX, review an Evidence Map, and use finite Pack actions only when the service verifies access.</p><ul><li>1 anonymous scan total</li><li>1 role / JD slot</li><li>3 tailoring uses · 3 re-scans · 5 exports</li></ul></div><Link className="btn btn-primary" href="/ats-resume-checker">Open resume tools</Link></div>}
          {loaded && !error && session?.user && tab === 'coach' && <div id="workspace-coach" role="tabpanel" className="workspace-status-card workspace-locked"><span className="status-chip">Unavailable</span><h2>Career Coach is not connected here</h2><p>No Coach API contract is present in this frontend. Questions, remaining quota, and replies are therefore not displayed or simulated.</p><Link className="btn btn-secondary" href="/pricing">Review eligible access</Link></div>}
          {loaded && !error && session?.user && tab === 'jobs' && <div id="workspace-jobs" role="tabpanel" className="workspace-status-card workspace-locked"><span className="status-chip">Unavailable</span><h2>No verified listings currently available</h2><p>No Job Feed API contract is present in this frontend. Listings and source attribution will appear only after a live provider response can be verified.</p><small>Planned source: Adzuna · Listings are subject to provider availability.</small></div>}
        </section>
      </div>
    </main>
  );
}
