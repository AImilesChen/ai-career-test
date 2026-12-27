import type { MetadataRoute } from 'next';
import { atsResourcePaths } from '@/lib/ats-resources';
import { careerTestGuidePaths } from '@/lib/career-test-guides';
import { seoPages, siteUrl } from '@/lib/content';
import { mergePublicCatalogPaths } from '@/lib/sitemap-contract';
import { isPublicCatalogEnabled, listSitemapCatalogSlugs } from '@/lib/server/journey-catalog';
import { isBlogEnabled } from '@/lib/blog/contract';
import { env } from '@/lib/server/env';
import { listSitemapBlogPosts } from '@/lib/server/blog-sitemap';

// Catalog visibility and launch readiness are runtime Cloudflare/D1 state.
// Prevent the sitemap from freezing build-time flags into production.
export const dynamic = 'force-dynamic';

async function catalogPaths(): Promise<string[][]> {
  const groups = await Promise.all((['career', 'interview'] as const).map(async (kind) => {
    try {
      if (!isPublicCatalogEnabled(kind)) return [];
      return await listSitemapCatalogSlugs(kind);
    }
    catch { return []; }
  }));
  return groups;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const basePaths = [
    '', '/ats-resume-checker', '/ats-resume-checker/sample', ...atsResourcePaths, ...careerTestGuidePaths, '/resume-builder', '/resume-templates', '/report/sample', '/pricing', ...Object.keys(seoPages),
    '/about',
    '/methodology',
    '/editorial-policy',
    '/support',
    '/privacy', '/terms', '/cookie-policy', '/refund-policy', '/disclaimer', '/ai-policy',
  ];
  const [careerPaths, interviewPaths] = await catalogPaths();
  const paths = mergePublicCatalogPaths(basePaths, careerPaths, interviewPaths);
  const base = paths.map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: new Date(path === '' ? '2026-12-25' : path === '/report/sample' ? '2026-12-26' : path.startsWith('/resources/') ? '2026-08-08' : '2026-07-31'),
    changeFrequency: (path === '' ? 'weekly' : 'monthly') as 'weekly' | 'monthly',
    priority: path === '' ? 1 : path === '/ats-resume-checker' || path.startsWith('/report') || path === '/pricing' ? 0.8 : path.startsWith('/resources/') ? 0.75 : 0.7,
  }));
  if (!isBlogEnabled(env().BLOG_ENABLED)) return base;
  try {
    const posts = await listSitemapBlogPosts();
    return [...base, { url: `${siteUrl}/blog`, lastModified: new Date(), changeFrequency: 'weekly' as const, priority: 0.75 }, ...posts.map((post) => ({ url: `${siteUrl}${post.path}`, lastModified: post.lastModified, changeFrequency: 'monthly' as const, priority: 0.7 }))];
  } catch { return base; }
}
