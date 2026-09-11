import type { Metadata } from 'next';
import Image from 'next/image';
import { getArticleCover } from '@/lib/blog/article-cover';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BLOG_CATEGORIES } from '@/lib/blog/contract';
import { blogEnabled, listPublicPosts } from '@/lib/server/blog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ page?: string; category?: string }> }): Promise<Metadata> {
  const query = await searchParams;
  return {
    title: 'Career Advice Blog',
    description: 'Practical, evidence-led guidance for career planning, job search, resumes, interviews, career changes and the future of work.',
    alternates: { canonical: '/blog' },
    robots: query.page || query.category ? { index: false, follow: true } : { index: true, follow: true },
  };
}

function pageHref(page: number, category?: string) {
  const query = new URLSearchParams();
  if (page > 1) query.set('page', String(page));
  if (category) query.set('category', category);
  return `/blog${query.size ? `?${query}` : ''}`;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string; category?: string }> }) {
  if (!blogEnabled()) notFound();
  const query = await searchParams;
  let data;
  try {
    data = await listPublicPosts(Number(query.page || 1), query.category);
  } catch {
    notFound();
  }

  return (
    <main id="main" className="blog-page">
      <header className="blog-hero">
        <div className="shell blog-hero-inner">
          <p className="eyebrow">AI Career Test · Career guidance</p>
          <h1>Practical career advice for your next move</h1>
          <p>Evidence-led guidance to help you make clearer career decisions and take realistic next steps.</p>
        </div>
      </header>

      <div className="shell blog-content">
        <nav className="blog-categories" aria-label="Blog categories">
          <Link className={!query.category ? 'is-active' : undefined} aria-current={!query.category ? 'page' : undefined} href="/blog">All topics</Link>
          {BLOG_CATEGORIES.map((category) => (
            <Link className={query.category === category.slug ? 'is-active' : undefined} aria-current={query.category === category.slug ? 'page' : undefined} key={category.slug} href={`/blog?category=${category.slug}`}>{category.name}</Link>
          ))}
        </nav>

        <section className="blog-grid" aria-label="Articles">
          {data.posts.length ? data.posts.map((post) => (
            <article className="blog-card" key={post.id}>
              <Link className="blog-card-media" href={`/blog/${post.slug}`} tabIndex={-1} aria-hidden="true">
                <Image src={getArticleCover(post.slug, post.cover_image_url)} alt="" width={720} height={405} />
              </Link>
              <div className="blog-card-copy">
                <p className="eyebrow">{post.category.name}</p>
                <h2><Link href={`/blog/${post.slug}`}>{post.title}</Link></h2>
                <p>{post.excerpt}</p>
                <small>By {post.author_name} · {new Date(post.published_at).toLocaleDateString('en-US', { dateStyle: 'medium' })}</small>
              </div>
            </article>
          )) : (
            <div className="blog-empty">
              <p className="eyebrow">Career guidance</p>
              <h2>Articles are on the way</h2>
              <p>Published, reviewed guidance will appear here. You can continue with the free career resources available now.</p>
              <Link className="btn btn-secondary" href="/resources">Explore career resources</Link>
            </div>
          )}
        </section>

        {data.total_pages > 1 && (
          <nav className="blog-pagination" aria-label="Blog pages">
            {data.page > 1 && <Link className="btn btn-secondary" href={pageHref(data.page - 1, query.category)}>Previous</Link>}
            <span>Page {data.page} of {data.total_pages}</span>
            {data.page < data.total_pages && <Link className="btn btn-secondary" href={pageHref(data.page + 1, query.category)}>Next</Link>}
          </nav>
        )}
      </div>
    </main>
  );
}
