'use client';

import { useCallback, useEffect, useState } from 'react';

type Revision = { id: string; status: string; action: string; change_summary: string; created_by: string; created_at: string };
function csrfToken() { return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || ''); }

export function BlogRevisionList({ id }: { id: string }) {
  const [items, setItems] = useState<Revision[] | null>(null);
  const [message, setMessage] = useState('Loading revisions…');
  const load = useCallback(async () => {
    try { const response = await fetch(`/v1/admin/blog/posts/${id}/revisions`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body?.error?.message || 'Revisions could not be loaded.'); setItems(body.revisions || []); setMessage(''); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Revisions could not be loaded.'); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function restore(revisionId: string) {
    setMessage('Restoring as a new draft…');
    try { const response = await fetch(`/v1/admin/blog/posts/${id}/revisions/${revisionId}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': crypto.randomUUID() }, body: '{}' }); const body = await response.json(); if (!response.ok) throw new Error(body?.error?.message || 'Revision was not restored.'); setMessage('Revision restored as a new working draft.'); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Revision was not restored.'); }
  }
  if (!items) return <div className="blog-admin-state"><p>{message}</p></div>;
  return <section className="blog-admin-card"><p className="blog-editor-message" role="status">{message}</p>{items.length ? <ol className="blog-revision-list">{items.map((revision) => <li key={revision.id}><div><strong>{revision.change_summary}</strong><small>{revision.action} · {revision.status} · {new Date(revision.created_at).toLocaleString('en-US')}</small></div><button className="btn btn-secondary" type="button" onClick={() => restore(revision.id)}>Restore as draft</button></li>)}</ol> : <p className="muted">No revisions are available.</p>}</section>;
}
