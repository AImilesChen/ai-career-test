'use client';

import { useEffect, useState } from 'react';

type Assignment = {
  user_id: string;
  account_email?: string | null;
  name?: string | null;
  role: 'editor' | 'publisher' | 'admin';
  status: 'active' | 'pending' | 'revoked';
};
const roles = ['editor', 'publisher', 'admin'] as const;

function csrfToken() {
  return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || '');
}

export function BlogAccessManager() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [accountEmail, setAccountEmail] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('Loading access assignments…');

  async function load() {
    try {
      const response = await fetch('/v1/admin/blog/access', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Access assignments could not be loaded.');
      setAssignments(body.assignments || []);
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Access assignments could not be loaded.');
    }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage('Saving access…');
    try {
      const response = await fetch('/v1/admin/blog/access', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() },
        body: JSON.stringify({ account_email: accountEmail, roles: selected }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Access was not updated.');
      setMessage(body.status === 'pending' ? 'Invitation saved. Access activates on the member’s first Google sign-in.' : 'Access updated.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Access was not updated.');
    }
  }

  const active = assignments.filter((assignment) => assignment.status === 'active' || assignment.status === 'pending');
  return <div className="blog-access-grid">
    <form className="blog-admin-card blog-access-form" onSubmit={save}>
      <h2>Assign roles</h2>
      <label>Google account email<input required type="email" value={accountEmail} onChange={(event) => setAccountEmail(event.target.value)} /></label>
      <p className="muted">You can assign roles before the member signs in. Pending access activates automatically on their first Google sign-in.</p>
      <fieldset><legend>Blog roles</legend>{roles.map((role) => <label key={role}><input type="checkbox" checked={selected.includes(role)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, role] : current.filter((value) => value !== role))} /> {role === 'admin' ? 'Blog Admin' : role[0].toUpperCase() + role.slice(1)}</label>)}</fieldset>
      <button className="btn btn-primary" type="submit">Save roles</button>
      <p className="blog-editor-message" role="status">{message}</p>
    </form>
    <section className="blog-admin-card">
      <h2>Active assignments</h2>
      {active.length ? <ul className="blog-access-list">{active.map((assignment) => <li key={`${assignment.account_email || assignment.user_id}-${assignment.role}`}><span><strong>{assignment.account_email || assignment.user_id}</strong>{assignment.name && <small>{assignment.name}</small>}</span><span className="blog-status">{assignment.role}{assignment.status === 'pending' ? ' · pending sign-in' : ''}</span></li>)}</ul> : <p className="muted">No database role assignments are active. Bootstrap Blog Admins are configured separately.</p>}
    </section>
  </div>;
}
