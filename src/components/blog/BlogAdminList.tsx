'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Post = { id: string; title: string; slug: string; status: string; version: number; published_at?: string | null; scheduled_at?: string | null; updated_at: string };

export function BlogAdminList() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/v1/admin/blog/posts', { cache: 'no-store' }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message || 'Articles could not be loaded.');
      setPosts(body.posts || []);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Articles could not be loaded.'));
  }, []);
  if (error) return <div className="blog-admin-state is-error"><h2>Articles unavailable</h2><p>{error}</p></div>;
  if (!posts) return <div className="blog-admin-state"><p>Loading articles…</p></div>;
  if (!posts.length) return <div className="blog-admin-state"><h2>No articles yet</h2><p>Create the first working draft. Draft content is never shown on public pages.</p><Link className="btn btn-primary" href="/admin/blog/posts/new">New article</Link></div>;
  return <div className="blog-admin-table-wrap"><table className="blog-admin-table"><thead><tr><th>Article</th><th>Status</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{posts.map((post) => <tr key={post.id}><td><strong>{post.title}</strong><small>/{post.slug}</small></td><td><span className="blog-status">{post.status.replace('_', ' ')}</span></td><td>{new Date(post.updated_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</td><td><div className="blog-row-actions"><Link href={`/admin/blog/posts/${post.id}/edit`}>Edit</Link><Link href={`/admin/blog/posts/${post.id}/preview`}>Preview</Link><Link href={`/admin/blog/posts/${post.id}/revisions`}>History</Link></div></td></tr>)}</tbody></table></div>;
}
