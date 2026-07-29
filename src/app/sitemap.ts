import type { MetadataRoute } from 'next';
import { seoPages, siteUrl } from '@/lib/content';
import { mergePublicCatalogPaths } from '@/lib/sitemap-contract';
import { listSitemapCatalogSlugs } from '@/lib/server/journey-catalog';

async function catalogPaths(): Promise<string[][]> {
  const groups = await Promise.all(['career', 'interview'].map(async (kind) => {
    try { return await listSitemapCatalogSlugs(kind as 'career' | 'interview'); }
    catch { return []; }
  }));
  return groups;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const basePaths = [
    '', '/ats-resume-checker', '/report/sample', '/pricing', ...Object.keys(seoPages),
    '/privacy', '/terms', '/cookie-policy', '/refund-policy', '/disclaimer', '/ai-policy',
  ];
  const [careerPaths, interviewPaths] = await catalogPaths();
  const paths = mergePublicCatalogPaths(basePaths, careerPaths, interviewPaths);
  return paths.map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: new Date('2026-07-29'),
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : path === '/ats-resume-checker' || path.startsWith('/report') || path === '/pricing' ? 0.8 : 0.7,
  }));
}
