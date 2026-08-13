import { notFound } from 'next/navigation';
import { renderSafeMarkdown } from '@/lib/blog/contract';
import { env } from '@/lib/server/env';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await env().DB.prepare('SELECT title,excerpt,content_source,author_name,updated_at FROM blog_posts WHERE id=?').bind(id).first();
  if (!post) notFound();
  return <section><header className="blog-admin-heading"><div><p className="eyebrow">Private working view</p><h1>Authorized preview</h1><p>Working revision for article {id}. Public visitors cannot access this route.</p></div></header><article className="blog-admin-card blog-preview"><h1>{String(post.title)}</h1><p className="blog-standfirst">{String(post.excerpt)}</p><p className="blog-byline">By {String(post.author_name || 'AI Career Test Editorial Team')} · Updated {new Date(String(post.updated_at)).toLocaleString('en-US')}</p><div className="blog-prose" dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(String(post.content_source || '')) }} /></article></section>;
}
