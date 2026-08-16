'use client';

import { useState } from 'react';
import { blogActionErrorMessage } from './blog-action-error';

function csrfToken() {
  return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || '');
}

const actions = [
  ['submit', 'Submit for review'],
  ['publish', 'Publish now'],
  ['unpublish', 'Unpublish'],
  ['archive', 'Archive'],
] as const;

export function BlogActions({ id }: { id: string }) {
  const [scheduledAt, setScheduledAt] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  async function run(action: string, body: Record<string, unknown> = {}) {
    setBusy(action); setMessage('Working…');
    try {
      const response = await fetch(`/v1/admin/blog/posts/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ change_summary: action, ...body }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(blogActionErrorMessage(result, `${action} failed.`));
      setMessage(`Article moved to ${result.status}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `${action} failed.`);
    } finally { setBusy(''); }
  }

  return <section className="blog-admin-card blog-actions" aria-labelledby="blog-actions-title"><h2 id="blog-actions-title">Workflow</h2><div className="blog-action-buttons">{actions.map(([action, label]) => <button className={action === 'publish' ? 'btn btn-primary' : 'btn btn-secondary'} disabled={Boolean(busy)} key={action} onClick={() => run(action)} type="button">{busy === action ? 'Working…' : label}</button>)}</div><div className="blog-schedule"><label>Schedule publication<input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></label><button className="btn btn-secondary" disabled={Boolean(busy) || !scheduledAt} onClick={() => run('schedule', { scheduled_at: new Date(scheduledAt).toISOString() })} type="button">Schedule</button></div><p className="blog-editor-message" role="status">{message}</p></section>;
}
