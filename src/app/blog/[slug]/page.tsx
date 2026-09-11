import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getArticleCover, getArticleCoverUrl } from '@/lib/blog/article-cover';
import { getPublicPost } from '@/lib/server/blog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const result = await getPublicPost((await params).slug);
  if (!result.post) return { title: 'Article unavailable', robots: { index: false, follow: false } };
  const post = result.post;
  const ogTitle = post.og_title || post.seo_title;
  const ogDescription = post.og_description || post.meta_description;
  const ogImage = getArticleCoverUrl(post.slug, post.og_image_url || post.cover_image_url);
  return {
    title: { absolute: post.seo_title },
    description: post.meta_description,
    alternates: { canonical: `/blog/${post.slug}` },
    robots: { index: true, follow: true },
    openGraph: { type: 'article', url: `/blog/${post.slug}`, title: ogTitle, description: ogDescription, images: [ogImage], publishedTime: post.published_at, modifiedTime: post.updated_at },
    twitter: { card: 'summary_large_image', title: ogTitle, description: ogDescription, images: [ogImage] },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const result = await getPublicPost((await params).slug);
  if (result.status !== 200 || !result.post) notFound();
  const post = result.post;
  const articleCover = getArticleCover(post.slug, post.cover_image_url);
  const articleSchema = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title,
    description: post.meta_description, image: getArticleCoverUrl(post.slug, post.cover_image_url), datePublished: post.published_at,
    dateModified: post.updated_at, author: { '@type': 'Person', name: post.author_name },
    publisher: { '@type': 'Organization', name: 'AI Career Test', url: 'https://aicareertest.work' },
    mainEntityOfPage: `https://aicareertest.work/blog/${post.slug}`,
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://aicareertest.work/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://aicareertest.work/blog' },
      { '@type': 'ListItem', position: 3, name: post.title, item: `https://aicareertest.work/blog/${post.slug}` },
    ],
  };

  return (
    <main id="main" className="blog-article-page">
      <div className="shell blog-article-shell">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([articleSchema, breadcrumbSchema]).replace(/</g, '\\u003c') }} />
        <nav className="blog-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/blog">Blog</Link><span aria-hidden="true">/</span><span>{post.title}</span></nav>
        <article className="blog-article">
          <header className="blog-article-header">
            <div className="blog-article-intro">
              <p className="eyebrow">{post.category.name}</p>
              <h1>{post.title}</h1>
              <p className="blog-standfirst">{post.excerpt}</p>
              <p className="blog-reading-time">{post.word_count.toLocaleString('en-US')} words · {post.reading_time_minutes} min read</p>
              <p className="blog-byline">By {post.author_name} · Published {new Date(post.published_at).toLocaleDateString('en-US', { dateStyle: 'long' })}{post.updated_at !== post.published_at && <> · Updated {new Date(post.updated_at).toLocaleDateString('en-US', { dateStyle: 'long' })}</>}</p>
            </div>
            <Image className="blog-cover" src={articleCover} alt={post.cover_image_alt} width={1600} height={900} priority />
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
