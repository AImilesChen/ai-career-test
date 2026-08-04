'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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

type Feed = {
  status: 'available' | 'empty' | 'unavailable';
  reason?: UnavailableReason;
  stale?: boolean;
  jobs: Array<{ id: string; title: string; company: string; location: string; description: string; url: string | null; createdAt: string | null }>;
  attribution: { label: string; url: string };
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

export function JobFeedClient({ assessmentId }: { assessmentId: string }) {
  const [state, setState] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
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
    void load(1);
    return () => { requestVersion.current += 1; };
  }, [load]);
  const unavailable = state?.status === 'unavailable' ? unavailableCopy(state.reason) : null;
  const available = state?.status === 'available' ? state : null;
  const canGoNext = Boolean(available && available.jobs.length === 10 && page < 3);

  return <main id="main" className="section">
    <div className="shell prose panel">
      <p className="eyebrow">Curated from assessment careers</p>
      <h1>Job Feed</h1>
      <p>Listings are selected from your top assessment careers. Availability and accuracy remain the provider’s responsibility; this is not a job guarantee or application service.</p>
      {loading && !state && !error && <p role="status">Loading verified listings…</p>}
      {loading && state && <p role="status" aria-live="polite">Loading page {page}… Current listings remain available.</p>}
      {error && <div role="alert" className="error">{error} <button className="btn btn-secondary" disabled={loading} onClick={() => void load(page)}>Retry</button> <Link href="/support">Get support</Link></div>}
      {unavailable && <div className="workspace-status-card">
        <h2>{unavailable.title}</h2>
        <p>{unavailable.detail}</p>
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
            <p>Page {page} of up to 3 · Open a listing on Adzuna to review the current details and apply.</p>
          </div>
          <button className="btn btn-secondary" disabled={loading} onClick={() => void load(page)}>Refresh current page</button>
        </header>
        <div className="job-feed-list">
          {available.jobs.map((job) => {
            const postedDate = formatPostedDate(job.createdAt);
            return <article className="job-feed-card" key={job.id}>
              <div className="job-feed-card-copy">
                <h3>{job.title}</h3>
                <p className="job-feed-card-meta"><strong>{job.company}</strong><span>{job.location}</span>{postedDate && <span>Posted {postedDate}</span>}</p>
                <p>{job.description}</p>
              </div>
              {job.url && <a className="btn btn-primary" href={job.url} target="_blank" rel="noopener noreferrer" aria-label={`View ${job.title} on Adzuna`}>View on Adzuna</a>}
            </article>;
          })}
        </div>
        <nav className="job-feed-pagination" aria-label="Job Feed pages">
          <button className="btn btn-secondary" disabled={loading || page === 1} onClick={() => void load(Math.max(1, page - 1))}>Previous page</button>
          <span aria-current="page">Page {page} of up to 3</span>
          <button className="btn btn-secondary" disabled={loading || !canGoNext} onClick={() => void load(Math.min(3, page + 1))}>Next page</button>
        </nav>
      </section>}
      {state && <p className="job-feed-attribution"><a href={state.attribution.url} target="_blank" rel="noopener noreferrer">{state.attribution.label}</a></p>}
    </div>
  </main>;
}
