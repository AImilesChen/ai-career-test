'use client';

import { useCallback, useEffect, useState } from 'react';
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
  jobs: Array<{ id: string; title: string; company: string; location: string; description: string; url: string | null }>;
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

export function JobFeedClient({ assessmentId }: { assessmentId: string }) {
  const [state, setState] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setState(null);
    setError('');
    try {
      const response = await fetch(`/v1/job-feed?assessmentId=${encodeURIComponent(assessmentId)}`);
      if (!response.ok) throw new Error(response.status === 403 ? 'An active report or resume entitlement is required.' : 'Job Feed could not be loaded.');
      setState(await response.json());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Job Feed is unavailable.');
    }
  }, [assessmentId]);

  useEffect(() => { void load(); }, [load]);
  const unavailable = state?.status === 'unavailable' ? unavailableCopy(state.reason) : null;

  return <main id="main" className="section">
    <div className="shell prose panel">
      <p className="eyebrow">Curated from assessment careers</p>
      <h1>Job Feed</h1>
      <p>Listings are selected from your top assessment careers. Availability and accuracy remain the provider’s responsibility; this is not a job guarantee or application service.</p>
      {!state && !error && <p role="status">Loading verified listings…</p>}
      {error && <div role="alert" className="error">{error} <button className="btn btn-secondary" onClick={() => void load()}>Retry</button> <Link href="/support">Get support</Link></div>}
      {unavailable && <div className="workspace-status-card">
        <h2>{unavailable.title}</h2>
        <p>{unavailable.detail}</p>
        <button className="btn btn-primary" onClick={() => void load()}>Try again</button>
        {(state?.reason === 'configuration_missing' || state?.reason === 'provider_auth_failed') && <p><Link href="/support">Contact support</Link></p>}
      </div>}
      {state?.status === 'empty' && <section className="workspace-status-card job-feed-empty-state" role="status" aria-live="polite" aria-labelledby="job-feed-empty-title">
        <span className="status-chip">No live match right now</span>
        <h2 id="job-feed-empty-title">No matching listings today</h2>
        <p>New listings can change after the provider refresh. You can still move forward by reviewing your career matches or strengthening your resume before applying.</p>
        <div className="job-feed-empty-actions" role="group" aria-label="Job search next steps">
          <Link className="btn btn-primary" href={`/results/${assessmentId}`}>Review career matches</Link>
          <Link className="btn btn-secondary" href="/ats-resume-checker">Check your resume</Link>
          <button className="btn btn-secondary" onClick={() => void load()}>Check again</button>
        </div>
      </section>}
      {state?.stale && <p role="status" className="status-chip">Showing recent verified listings while the live provider reconnects.</p>}
      {state?.jobs.map((job) => <article className="workspace-tool-card" key={job.id}>
        <div><h2>{job.title}</h2><p><strong>{job.company}</strong> · {job.location}</p><p>{job.description}</p></div>
        {job.url && <a className="btn btn-secondary" href={job.url} target="_blank" rel="noopener noreferrer">View on provider</a>}
      </article>)}
      {state && <p><a href={state.attribution.url} target="_blank" rel="noopener noreferrer">{state.attribution.label}</a></p>}
    </div>
  </main>;
}
