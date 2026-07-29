'use client';

import { useCallback, useEffect, useState } from 'react';

type Json = Record<string, unknown>;
type SourceType = 'practice'|'resume'|'cover_letter'|'mock_interview'|'negotiation';

async function mutate(url: string, method: string, body: Json) {
  const session = await fetch('/v1/auth/session', { cache: 'no-store' }).then((r) => r.json()) as { user?: unknown; csrfToken?: string };
  if (!session.user) throw new Error('AUTH_REQUIRED');
  const response = await fetch(url, { method, cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': `${method.toLowerCase()}-${Date.now()}-${crypto.randomUUID()}`, 'x-csrf-token': session.csrfToken || '' }, body: JSON.stringify(body) });
  const value = await response.json().catch(() => ({})) as Json;
  if (!response.ok) throw new Error(String((value.error as Json | undefined)?.code || `REQUEST_${response.status}`));
  return value;
}

export function JourneyTaskLinks({ sourceType, sourceId, suggestedLabel }: { sourceType: SourceType; sourceId: string; suggestedLabel: string }) {
  const [data, setData] = useState<Json>({}); const [actionKey, setActionKey] = useState(''); const [label, setLabel] = useState(suggestedLabel); const [confirmed, setConfirmed] = useState(false); const [message, setMessage] = useState('');
  const load = useCallback(async () => { try { const response = await fetch('/v1/journey-task-links', { cache: 'no-store' }); if (!response.ok) return; setData(await response.json() as Json); } catch { /* private enhancement remains optional */ } }, []);
  useEffect(() => { void load(); }, [load]);
  const actions = (data.actions as Json[] | undefined) || []; const links = ((data.links as Json[] | undefined) || []).filter((row) => row.source_type === sourceType && row.source_id === sourceId);
  async function create() { const action = actions.find((row) => `${String(row.plan_id)}:${String(row.id)}` === actionKey); if (!action) { setMessage('Choose a Growth action.'); return; } setMessage('Linking…'); try { await mutate('/v1/journey-task-links', 'POST', { sourceType, sourceId, growthPlanId: action.plan_id, growthActionId: action.id, label, confirmed }); setMessage('Linked. The Growth action status was not changed.'); setConfirmed(false); await load(); } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); } }
  async function remove(id: string) { setMessage('Removing link…'); try { await mutate(`/v1/journey-task-links/${encodeURIComponent(id)}`, 'DELETE', {}); setMessage('Link removed. Source and Growth action are unchanged.'); await load(); } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); } }
  return <section className="journey-editor"><h2>Link a next action</h2><p>This creates a reference only after confirmation. It never completes, edits, or deletes the Growth action.</p>{links.map((row) => <article key={String(row.id)}><strong>{String(row.label)}</strong><p>{String(row.action_title)} · {String(row.action_status)}</p><button className="button" onClick={() => void remove(String(row.id))}>Remove link only</button></article>)}{actions.length ? <><label>Growth action<select value={actionKey} onChange={(e) => setActionKey(e.target.value)}><option value="">Select…</option>{actions.map((row) => <option key={String(row.id)} value={`${String(row.plan_id)}:${String(row.id)}`}>{String(row.title)} · {String(row.status)}</option>)}</select></label><label>Link label<input minLength={1} maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} /></label><label className="journey-confirm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm creating this reference.</label><button className="button primary" disabled={!confirmed || !actionKey || !label.trim()} onClick={() => void create()}>Create link</button></> : <p>No active Growth actions are available.</p>}{message ? <p role="status">{message}</p> : null}</section>;
}
