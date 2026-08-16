'use client';

import { useEffect, useState } from 'react';

type Assignment = { user_id: string; account_email?: string | null; name?: string | null; role: 'editor' | 'publisher' | 'admin'; status: 'active' | 'pending' | 'revoked' };
type PublisherToken = { id: string; label: string; token_prefix: string; status: 'active' | 'revoked'; scopes: string[]; created_at: string; expires_at: string; last_used_at?: string | null; revoked_at?: string | null };
const roles = ['editor', 'publisher', 'admin'] as const;

function csrfToken() { return decodeURIComponent(document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('__aict_csrf='))?.slice(12) || ''); }
async function responseBody(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || 'The request could not be completed.');
  return body;
}

export function BlogAccessManager() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [accountEmail, setAccountEmail] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('Loading access assignments…');
  const [tokens, setTokens] = useState<PublisherToken[]>([]);
  const [tokenName, setTokenName] = useState('');
  const [tokenMessage, setTokenMessage] = useState('Loading Publisher tokens…');
  const [oneTimeToken, setOneTimeToken] = useState('');

  async function loadAccess() {
    const body = await responseBody(await fetch('/v1/admin/blog/access', { cache: 'no-store' }));
    setAssignments(body.assignments || []); setMessage('');
  }
  async function loadTokens() {
    const body = await responseBody(await fetch('/v1/admin/blog/tokens', { cache: 'no-store' }));
    setTokens(body.tokens || []); setTokenMessage('');
  }
  useEffect(() => {
    void loadAccess().catch((error) => setMessage(error instanceof Error ? error.message : 'Access assignments could not be loaded.'));
    void loadTokens().catch((error) => setTokenMessage(error instanceof Error ? error.message : 'Publisher tokens could not be loaded.'));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage('Saving access…');
    try {
      const body = await responseBody(await fetch('/v1/admin/blog/access', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() }, body: JSON.stringify({ account_email: accountEmail, roles: selected }) }));
      setMessage(body.status === 'pending' ? 'Invitation saved. Access activates on the member’s first Google sign-in.' : 'Access updated.');
      await loadAccess();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Access was not updated.'); }
  }
  async function createToken(event: React.FormEvent) {
    event.preventDefault(); setTokenMessage('Creating token…'); setOneTimeToken('');
    try {
      const body = await responseBody(await fetch('/v1/admin/blog/tokens', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() }, body: JSON.stringify({ label: tokenName }) }));
      setOneTimeToken(body.token); setTokenName('');
      await loadTokens();
      setTokenMessage('Token created. Copy it now; it will not be shown again.');
    } catch (error) { setTokenMessage(error instanceof Error ? error.message : 'Token was not created.'); }
  }
  async function mutateToken(tokenId: string, action: 'revoke' | 'rotate') {
    setTokenMessage(action === 'rotate' ? 'Rotating token…' : 'Revoking token…'); setOneTimeToken('');
    try {
      const body = await responseBody(await fetch(`/v1/admin/blog/tokens/${tokenId}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() }, body: '{}' }));
      if (action === 'rotate') setOneTimeToken(body.token);
      await loadTokens();
      setTokenMessage(action === 'rotate' ? 'Token rotated. Copy the replacement now; the previous token is revoked.' : 'Token revoked.');
    } catch (error) { setTokenMessage(error instanceof Error ? error.message : 'Token could not be updated.'); }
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
    <form className="blog-admin-card blog-access-form" onSubmit={createToken}>
      <h2>Publisher tokens</h2>
      <p className="muted">Create a restricted machine credential for one publisher. It cannot manage access, delete articles, or enter the site Admin.</p>
      <label>Token name<input required maxLength={80} value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder="Example: 圆圆" /></label>
      <button className="btn btn-primary" type="submit">Create token</button>
      {oneTimeToken && <div className="blog-token-secret" role="alert"><strong>One-time token</strong><code>{oneTimeToken}</code><button className="btn" type="button" onClick={() => void navigator.clipboard?.writeText(oneTimeToken)}>Copy token</button></div>}
      <p className="blog-editor-message" role="status">{tokenMessage}</p>
    </form>
    <section className="blog-admin-card">
      <h2>Machine publishers</h2>
      {tokens.length ? <ul className="blog-access-list">{tokens.map((token) => <li key={token.id}><span><strong>{token.label}</strong><small>{token.token_prefix}… · expires {new Date(token.expires_at).toLocaleDateString()}</small></span><span className="blog-token-actions"><span className="blog-status">{token.status}</span>{token.status === 'active' && <><button className="btn" type="button" onClick={() => void mutateToken(token.id, 'rotate')}>Rotate</button><button className="btn" type="button" onClick={() => void mutateToken(token.id, 'revoke')}>Revoke</button></>}</span></li>)}</ul> : <p className="muted">No Publisher tokens have been created.</p>}
    </section>
  </div>;
}
