'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

type UnavailableReason =
  | 'configuration_missing'
  | 'provider_auth_failed'
  | 'provider_rate_limited'
  | 'provider_timeout'
  | 'provider_network_error'
  | 'provider_unavailable'
  | 'provider_invalid_response'
  | 'no_career_matches';

type Job = { id: string; title: string; company: string; location: string; description: string; url: string | null; createdAt: string | null; preference?: string; targetId?: string | null };
const FILTER_NOW = Date.now();

type Recommendation = {
  careerTitle: string | null;
  matchScore: number | null;
  signals: Array<{ key: string; label: string; score: number }>;
};

type Feed = {
  status: 'available' | 'empty' | 'unavailable';
  reason?: UnavailableReason;
  stale?: boolean;
  jobs: Job[];
  recommendation?: Recommendation;
  attribution: { label: string; url: string };
  hasNextPage?: boolean;
};

function unavailableCopy(reason?: UnavailableReason) {
  if (reason === 'configuration_missing' || reason === 'provider_auth_failed') {
    return {
      title: 'Job listings need service attention',
      detail: 'The live listing service is not ready right now. Try again later or contact support if this continues.',
    };
  }
  if (reason === 'no_career_matches') {
    return {
      title: 'Career matches are still being prepared',
      detail: 'Return to your career result, then try the Job Feed again when your matches are available.',
    };
  }
  return {
    title: 'Listings are temporarily unavailable',
    detail: 'The live provider did not return verified listings. We do not show sample or fabricated jobs.',
  };
}

function formatPostedDate(value: string | null) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(timestamp);
}

function formatProviderSummary(value: string) {
  const summary = value.trim();
  return /[.!?…]$/.test(summary) ? summary : `${summary}…`;
}

export function JobFeedClient({ assessmentId, returnTo }: { assessmentId: string; returnTo?: '/workspace/cover-letters/new' }) {
  const [state, setState] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [location, setLocation] = useState('all');
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [postedWithin, setPostedWithin] = useState('any');
  const [sort, setSort] = useState('newest');
  const [actionState, setActionState] = useState<Record<string, { message: string; targetId?: string | null }>>({});
  const requestVersion = useRef(0);
  const detailRef = useRef<HTMLElement | null>(null);
  const detailTriggerRef = useRef<HTMLButtonElement | null>(null);
  const load = useCallback(async (requestedPage: number) => {
    const requestId = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/v1/job-feed?assessmentId=${encodeURIComponent(assessmentId)}&page=${requestedPage}`);
      if (!response.ok) throw new Error(response.status === 403 ? 'An active report or resume entitlement is required.' : 'Job Feed could not be loaded.');
      const nextState = await response.json() as Feed;
      if (requestId !== requestVersion.current) return;
      setState(nextState);
      setPage(requestedPage);
      setSelectedJobId(null);
    } catch (loadError) {
      if (requestId !== requestVersion.current) return;
      setError(loadError instanceof Error ? loadError.message : 'Job Feed is unavailable.');
    } finally {
      if (requestId === requestVersion.current) setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    requestVersion.current += 1;
    setState(null);
    setError('');
    setPage(1);
    setSelectedJobId(null);
    void load(1);
    return () => { requestVersion.current += 1; };
  }, [load]);
  const unavailable = state?.status === 'unavailable' ? unavailableCopy(state.reason) : null;
  const available = state?.status === 'available' ? state : null;
  const canGoNext = Boolean(available?.hasNextPage && page < 3);
  const selectedJob = available?.jobs.find((job) => job.id === selectedJobId) ?? null;
  const locations = useMemo(() => Array.from(new Set(available?.jobs.map((job) => job.location) || [])).sort(), [available]);
  const visibleJobs = useMemo(() => {
    const cutoff = postedWithin === 'any' ? null : FILTER_NOW - Number(postedWithin) * 86_400_000;
    return [...(available?.jobs || [])].filter((job) => location === 'all' || job.location === location)
      .filter((job) => !remoteOnly || /remote/i.test(job.location))
      .filter((job) => !cutoff || (job.createdAt ? Date.parse(job.createdAt) >= cutoff : false))
      .sort((a, b) => sort === 'oldest' ? Date.parse(a.createdAt || '9999') - Date.parse(b.createdAt || '9999') : Date.parse(b.createdAt || '1970') - Date.parse(a.createdAt || '1970'));
  }, [available, location, postedWithin, remoteOnly, sort]);
  async function jobAction(job: Job, action: 'save' | 'dismiss') {
    const csrf = decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || '');
    const response = await fetch('/v1/job-feed/actions', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: JSON.stringify({ action, assessmentId, page, job }) });
    if (!response.ok) { setActionState((current) => ({ ...current, [job.id]: { message: response.status === 401 ? 'Sign in to save jobs.' : 'Job action failed.' } })); return; }
    const value = await response.json() as { item: { targetId?: string | null } };
    if (action === 'dismiss') { setState((current) => current ? { ...current, jobs: current.jobs.filter((item) => item.id !== job.id) } : current); setSelectedJobId(null); return; }
    setActionState((current) => ({ ...current, [job.id]: { message: 'Saved', targetId: value.item.targetId } }));
  }
  const closeJobDetails = useCallback(() => {
    setSelectedJobId(null);
    detailTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!selectedJob) return;
    detailRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeJobDetails();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [closeJobDetails, selectedJob]);

  return <main id="main" className="section job-feed-main">
    <div className="shell job-feed-shell">
      <header className="job-feed-intro">
        <div>
          <p className="eyebrow">Matched from your career assessment</p>
          <h1>Job Feed</h1>
          <p className="job-feed-lead">Jobs matched to your assessment results</p>
        </div>
        <div className="job-feed-live-summary" aria-live="polite">
          <strong>{available ? `${available.jobs.length} ${available.stale ? 'recent' : 'live'} listings from Adzuna` : 'Live jobs from Adzuna'}</strong>
          <span>{available ? `Page ${page} of up to 3` : 'Verified provider listings'}</span>
        </div>
      </header>

      <div className="job-feed-surface panel">
        {loading && !state && !error && <p role="status" className="job-feed-loading">Loading verified listings…</p>}
        {loading && state && <p role="status" aria-live="polite" className="job-feed-loading">Loading page {page}… Current listings remain available.</p>}
        {error && <div role="alert" className="error">{error} <button className="btn btn-secondary" disabled={loading} onClick={() => void load(page)}>Retry</button> <Link href="/support">Get support</Link></div>}
        {unavailable && <div className="workspace-status-card">
          <h2>{unavailable.title}</h2>
          <p>{unavailable.detail}</p><Link className="text-link" href="/workspace?tab=jobs">Choose another report</Link>
          <button className="btn btn-primary" disabled={loading} onClick={() => void load(page)}>Try again</button>
          {(state?.reason === 'configuration_missing' || state?.reason === 'provider_auth_failed') && <p><Link href="/support">Contact support</Link></p>}
        </div>}
        {state?.status === 'empty' && <section className="workspace-status-card job-feed-empty-state" role="status" aria-live="polite" aria-labelledby="job-feed-empty-title">
          <span className="status-chip">No live match right now</span>
          <h2 id="job-feed-empty-title">No matching listings today</h2>
          <p>New listings can change after the provider refresh. Review your career matches or strengthen your resume while you wait.</p>
          <div className="job-feed-empty-actions" role="group" aria-label="Job search next steps">
            <Link className="btn btn-primary" href={`/results/${assessmentId}`}>Review career matches</Link>
            <Link className="btn btn-secondary" href="/ats-resume-checker">Check your resume</Link>
            {page > 1 && <button className="btn btn-secondary" disabled={loading} onClick={() => void load(Math.max(1, page - 1))}>Previous results</button>}
            <button className="btn btn-secondary" disabled={loading} onClick={() => void load(page)}>Check again</button>
          </div>
        </section>}
        {state?.stale && <p role="status" className="status-chip">Showing recent verified listings while the live provider reconnects.</p>}
        {available && <section className="job-feed-results" aria-labelledby="job-feed-results-title">
          <header className="job-feed-results-header">
            <div>
              <span className="status-chip">{available.stale ? 'Recent verified results' : 'Live provider results'}</span>
              <h2 id="job-feed-results-title">{available.jobs.length} verified {available.jobs.length === 1 ? 'listing' : 'listings'}</h2>
              <p>Select a role to review its available details without leaving this page.</p>
            </div>
            <button className="btn btn-secondary job-feed-refresh" disabled={loading} onClick={() => void load(page)}>Refresh current page</button>
          </header>

          <div className="job-feed-filters" role="group" aria-label="Filter and sort jobs">
            <label>Location<select aria-label="Location" value={location} onChange={(event) => setLocation(event.target.value)}><option value="all">All locations</option>{locations.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label><input aria-label="Remote only" type="checkbox" checked={remoteOnly} onChange={(event) => setRemoteOnly(event.target.checked)} /> Remote only</label>
            <label>Posted date<select aria-label="Posted date" value={postedWithin} onChange={(event) => setPostedWithin(event.target.value)}><option value="any">Any time</option><option value="7">Past 7 days</option><option value="30">Past 30 days</option></select></label>
            <label>Sort<select aria-label="Sort jobs" value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
            <Link href="/workspace/saved-jobs">Saved Jobs</Link>
          </div>

          <div className="job-feed-workspace">
            <div className="job-feed-list-column">
              <div className="job-feed-list">
                {visibleJobs.map((job) => {
                  const postedDate = formatPostedDate(job.createdAt);
                  const isSelected = selectedJobId === job.id;
                  return <article className={`job-feed-card${isSelected ? ' is-selected' : ''}`} key={job.id}>
                    <div className="job-feed-card-copy">
                      <h3>{job.title}</h3>
                      <p className="job-feed-card-meta"><strong>{job.company}</strong><span>{job.location}</span>{postedDate && <span>Posted {postedDate}</span>}</p>
                      <p className="job-feed-card-description">{job.description}</p>
                    </div>
                    <button className="job-feed-details-button" type="button" aria-label={`View details for ${job.title}`} aria-pressed={isSelected} onClick={(event) => {
                      detailTriggerRef.current = event.currentTarget;
                      setSelectedJobId(job.id);
                    }}>View details <span aria-hidden="true">→</span></button>
                  </article>;
                })}
              </div>
              <nav className="job-feed-pagination" aria-label="Job Feed pages">
                <button className="btn btn-secondary" disabled={loading || page === 1} onClick={() => void load(Math.max(1, page - 1))}>Previous page</button>
                <span aria-current="page">Page {page} of up to 3</span>
                <button className="btn btn-secondary" disabled={loading || !canGoNext} onClick={() => void load(Math.min(3, page + 1))}>Next page</button>
              </nav>
            </div>

            {selectedJob ? <aside ref={detailRef} tabIndex={-1} className="job-feed-detail" role="region" aria-label={`${selectedJob.title} details`}>
              <button className="job-feed-detail-close" type="button" aria-label="Close job details" onClick={closeJobDetails}>×</button>
              <p className="eyebrow">Job details</p>
              <h2>{selectedJob.title}</h2>
              <p className="job-feed-detail-company">{selectedJob.company}</p>
              <div className="job-feed-detail-meta">
                <span>{selectedJob.location}</span>
                {formatPostedDate(selectedJob.createdAt) && <span>Posted {formatPostedDate(selectedJob.createdAt)}</span>}
              </div>
              <div className="job-feed-detail-description">
                <h3>Role summary</h3>
                <p>{formatProviderSummary(selectedJob.description)}</p>
              </div>
              {available.recommendation?.careerTitle && <section className="job-feed-recommendation" role="group" aria-labelledby="job-feed-recommendation-title">
                <div className="job-feed-recommendation-heading">
                  <div>
                    <p className="job-feed-section-kicker">Assessment evidence</p>
                    <h3 id="job-feed-recommendation-title">Why this job was recommended</h3>
                  </div>
                  {available.recommendation.matchScore !== null && <strong className="job-feed-match-score" aria-label={`${available.recommendation.matchScore}% career direction match`}>
                    <span>{available.recommendation.matchScore}%</span>
                    <small>career direction</small>
                  </strong>}
                </div>
                <p>This verified listing was returned for your primary career direction, <strong>{available.recommendation.careerTitle}</strong>.</p>
                {available.recommendation.signals.length > 0 && <div className="job-feed-fit-signals" aria-label="Strongest assessment fit signals">
                  {available.recommendation.signals.map((signal) => <div key={signal.key}>
                    <span>{signal.label}</span>
                    <strong>{signal.score}</strong>
                  </div>)}
                </div>}
                <p className="job-feed-recommendation-limit">These are assessment signals for the broader career direction—not an employer screening score or hiring prediction.</p>
              </section>}
              <section className="job-feed-verify">
                <h3>Before you apply</h3>
                <p>Confirm the full responsibilities, requirements, location, and compensation on the original listing. Use the summary here to decide whether the role deserves a closer look.</p>
              </section>
              <p className="job-feed-provider-note">Job data provided by Adzuna. Review the latest original listing before applying.</p>
              <div className="job-feed-job-actions" role="group" aria-label="Job actions"><button className="btn btn-secondary" onClick={() => void jobAction(selectedJob, 'save')}>Save job</button><button className="btn btn-secondary" onClick={() => void jobAction(selectedJob, 'dismiss')}>Not interested</button></div>
              {actionState[selectedJob.id] && <p role="status">{actionState[selectedJob.id].message}</p>}
              {(actionState[selectedJob.id]?.targetId || selectedJob.targetId) && <nav className="job-feed-tool-links" aria-label="Tools for this job">{returnTo && <Link className="btn btn-primary" href={returnTo + '?target=' + encodeURIComponent(String(actionState[selectedJob.id]?.targetId || selectedJob.targetId))}>Continue to Cover Letter</Link>}<Link href={`/workspace/resumes/new?target=${encodeURIComponent(String(actionState[selectedJob.id]?.targetId || selectedJob.targetId))}`}>Tailor resume for this job</Link><Link href={`/workspace/interview-practice/new?target=${encodeURIComponent(String(actionState[selectedJob.id]?.targetId || selectedJob.targetId))}`}>Practice interview for this job</Link><Link href={`/ats-resume-checker?target=${encodeURIComponent(String(actionState[selectedJob.id]?.targetId || selectedJob.targetId))}`}>Run ATS check for this job</Link></nav>}
              {selectedJob.url && <a className="btn btn-primary job-feed-apply" href={selectedJob.url} target="_blank" rel="noopener noreferrer">Apply on Adzuna <span aria-hidden="true">↗</span></a>}
            </aside> : <aside className="job-feed-detail job-feed-detail-empty" aria-hidden="true">
              <span aria-hidden="true">↗</span>
              <h2>Choose a job to see details</h2>
              <p>Compare the available role summary here before opening the provider site.</p>
            </aside>}
          </div>
        </section>}

        {state && <footer className="job-feed-attribution"><a href={state.attribution.url} target="_blank" rel="noopener noreferrer">{state.attribution.label}</a><span>Review current details on the provider site before applying.</span></footer>}
      </div>
    </div>
  </main>;
}
