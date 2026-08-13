'use client';

import { useEffect, useState } from 'react';

type Assignment = { user_id: string; role: 'editor' | 'publisher' | 'admin'; status: 'active' | 'revoked' };
const roles = ['editor', 'publisher', 'admin'] as const;

function csrfToken() {
  return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || '');
}

export function BlogAccessManager() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [userId, setUserId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('Loading access assignments…');

  async function load() {
    try {
      const response = await fetch('/v1/admin/blog/access', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Access assignments could not be loaded.');
      setAssignments(body.assignments || []); setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Access assignments could not be loaded.'); }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage('Saving access…');
    try {
      const response = await fetch('/v1/admin/blog/access', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() }, body: JSON.stringify({ user_id: userId, roles: selected }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Access was not updated.');
      setMessage('Access updated.'); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Access was not updated.'); }
  }

  const active = assignments.filter((assignment) => assignment.status === 'active');
  return <div className="blog-access-grid"><form className="blog-admin-card blog-access-form" onSubmit={save}><h2>Assign roles</h2><label>Existing user ID<input required value={userId} onChange={(event) => setUserId(event.target.value)} /></label><fieldset><legend>Blog roles</legend>{roles.map((role) => <label key={role}><input type="checkbox" checked={selected.includes(role)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, role] : current.filter((value) => value !== role))} /> {role === 'admin' ? 'Blog Admin' : role[0].toUpperCase() + role.slice(1)}</label>)}</fieldset><button className="btn btn-primary" type="submit">Save access</button><p className="blog-editor-message" role="status">{message}</p></form><section className="blog-admin-card"><h2>Active assignments</h2>{active.length ? <ul className="blog-access-list">{active.map((assignment) => <li key={`${assignment.user_id}-${assignment.role}`}><code>{assignment.user_id}</code><span className="blog-status">{assignment.role}</span></li>)}</ul> : <p className="muted">No database role assignments are active. Bootstrap Blog Admins are configured separately.</p>}</section></div>;
}
