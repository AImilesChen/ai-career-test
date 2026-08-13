import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicPost } from '@/lib/server/blog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const result = await getPublicPost((await params).slug);
  if (!result.post) return { title: 'Article unavailable', robots: { index: false, follow: false } };
  const post = result.post;
  return {
    title: post.seo_title,
    description: post.meta_description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: 'article', title: post.seo_title, description: post.meta_description, images: [post.cover_image_url], publishedTime: post.published_at, modifiedTime: post.updated_at },
    twitter: { card: 'summary_large_image', title: post.seo_title, description: post.meta_description, images: [post.cover_image_url] },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const result = await getPublicPost((await params).slug);
  if (result.status !== 200 || !result.post) notFound();
  const post = result.post;
  const schema = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title,
    description: post.meta_description, image: post.cover_image_url, datePublished: post.published_at,
    dateModified: post.updated_at, author: { '@type': 'Person', name: post.author_name },
    publisher: { '@type': 'Organization', name: 'AI Career Test', url: 'https://aicareertest.work' },
    mainEntityOfPage: `https://aicareertest.work/blog/${post.slug}`,
  };

  return (
    <main id="main" className="blog-article-page">
      <div className="shell blog-article-shell">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
        <nav className="blog-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/blog">Blog</Link><span aria-hidden="true">/</span><span>{post.category.name}</span></nav>
        <article className="blog-article">
          <header className="blog-article-header">
            <p className="eyebrow">{post.category.name}</p>
            <h1>{post.title}</h1>
            <p className="blog-standfirst">{post.excerpt}</p>
            <p className="blog-byline">By {post.author_name} · {new Date(post.published_at).toLocaleDateString('en-US', { dateStyle: 'long' })}</p>
            <Image className="blog-cover" src={post.cover_image_url} alt={post.cover_image_alt} width={1200} height={675} unoptimized priority />
          </header>
          <div className="blog-prose" dangerouslySetInnerHTML={{ __html: post.content_html || '' }} />
          {post.sources.length > 0 && (
            <section className="blog-sources" aria-labelledby="blog-sources-heading">
              <h2 id="blog-sources-heading">Sources</h2>
              <ol>{post.sources.map((source, index) => <li key={index}>{typeof source === 'string' ? source : JSON.stringify(source)}</li>)}</ol>
            </section>
          )}
          {post.disclaimer && <aside className="blog-disclaimer"><strong>Important context</strong><p>{post.disclaimer}</p></aside>}
          <footer className="blog-author">
            <p className="eyebrow">About the author</p>
            <h2>{post.author_name}</h2>
            {post.author_bio && <p>{post.author_bio}</p>}
          </footer>
        </article>
        <aside className="blog-next-step">
          <div>
            <p className="eyebrow">Your next step</p>
            <h2>Turn reading into a clearer career direction</h2>
            <p>Use the free career test to organize your interests, work style, values, and strengths.</p>
          </div>
          <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
        </aside>
      </div>
    </main>
  );
}
