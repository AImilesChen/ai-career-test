'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export type ScanAccess = {
  v3?:boolean;member?:boolean;signedIn?:boolean;resets?:string;
  paid: boolean; free: boolean; review?: boolean; remaining?: number; edits?: number;
  scans: Array<{id: string; created: string; expires: string; version?: string}>;
};
const key = 'career:scan-return';
const scanPath = (id: string) => '/ats-resume-checker/scan/' + encodeURIComponent(id);

export function useScans(enabled = true) {
  const [access, setAccess] = useState<ScanAccess | null>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void Promise.resolve(fetch('/v1/workspace/resume', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal }))
      .then(async response => {
        const data = response?.ok && await response.json();
        if (!controller.signal.aborted) setAccess(Array.isArray(data?.scans) ? data : null);
      }).catch(() => { if (!controller.signal.aborted) setAccess(null); });
    return () => controller.abort();
  }, [enabled]);
  return access;
}

export function ScanHistory({access}: {access: ScanAccess | null | undefined}) {
  if (!access) return access === null ? <p role="alert">Scan history unavailable. Refresh to try again.</p> : null;
  return <section className="task-list">
    <div className="task-row"><div><strong>Resume checker</strong>
      <small>{scanCost(access)}</small></div><Link className="btn btn-secondary" href="/ats-resume-checker">Check a resume</Link></div>
    {access.scans.map((scan, index) => <div key={scan.id} className="task-row">
      <div><strong>Scan · {new Date(scan.created).toLocaleString('en-US')}</strong>
        <small>Available until {new Date(scan.expires).toLocaleDateString('en-US')}</small></div>
      <div className="task-actions">
        <Link className="text-link" href={scanPath(scan.id)}>View diagnosis{index === 0 ? ' · latest' : ''}</Link>
        {scan.version && <Link className="text-link" href={scanPath(scan.id) + '/versions/' + encodeURIComponent(scan.version)}>Latest version</Link>}
      </div>
    </div>)}
  </section>;
}

export function scanCost(access: ScanAccess) {
  if(access.v3){
    const reset=access.resets?new Date(access.resets).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}):'';
    if(access.member)return `Career Pro · ${access.remaining} scans and ${access.edits} edits remaining · Period ends ${reset} UTC`;
    if(!access.paid && access.signedIn)return `${access.remaining} of 5 free scans left · Resets ${reset} UTC`;
    if(!access.signedIn&&!access.free)return access.scans.length ? 'Your free resume review is ready.' : 'You’ve used your guest scan.';
  }
  if (access.paid) return access.remaining ? 'This scan uses 1 credit · ' + access.remaining + ' remaining.' : 'No complete scan credits remaining.';
  return access.free ? 'Your first basic scan is free. No career test required.' : 'Your free basic scan has been used.';
}

export function TailoringChoice({id}: {id: string}) {
  return <div className="task-panel">
    <div><h2>Tailor your resume to a job</h2>
      <p>The Resume Direction Pack includes targeted edits. Choose a career result or take the free test to include a career report with your pack.</p></div>
    <div className="task-actions">
      <Link className="btn btn-primary" href="/test?plan=resume" onClick={() => {
        rememberScan(id);
      }}>Review pack · $19.99</Link>
      <Link href="/workspace?tab=resume" className="text-link">Already purchased? Sign in</Link>
    </div>
  </div>;
}

export function rememberScan(id: string, assessment?: string) {
  try { sessionStorage.setItem(key, JSON.stringify({ id, assessment, until: Date.now() + 3600000 })); }
  catch { /* Workspace history remains available without storage. */ }
}

export function clearScanReturn() {
  try { sessionStorage.removeItem(key); } catch { /* optional */ }
}

export function bindScanReturn(assessment: string) {
  try {
    const task = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (task && task.until > Date.now() && !task.assessment)
      sessionStorage.setItem(key, JSON.stringify({...task, assessment}));
  } catch { clearScanReturn(); }
}

// Only show a link after the account service confirms ownership again.
export function ScanReturn({assessment}: {assessment: string}) {
  const [id, setId] = useState('');
  useEffect(() => {
    try {
      const task = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (!task || task.until <= Date.now()) return clearScanReturn();
      if (task.assessment === assessment) setId(task.id);
    } catch { clearScanReturn(); }
  }, [assessment]);
  const access = useScans(Boolean(id));
  if (!id) return null;
  if (access === null) return <Link className="text-link" href="/workspace?tab=resume">Find my scans</Link>;
  if (!access) return null;
  if (!access.scans.some(scan => scan.id === id)) return <p>Original scan unavailable. <Link href="/ats-resume-checker">Check your allowance before uploading again</Link></p>;
  return <Link className="btn btn-primary" href={scanPath(id)} onClick={clearScanReturn}>Return to my resume scan</Link>;
}
