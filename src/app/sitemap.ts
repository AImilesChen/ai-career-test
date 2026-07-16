import type { MetadataRoute } from 'next';
import { seoPages, siteUrl } from '@/lib/content';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    '',
    '/ai-career-test',
    '/report/sample',
    '/pricing',
    ...Object.keys(seoPages),
    '/privacy',
    '/terms',
    '/cookie-policy',
    '/refund-policy',
    '/disclaimer',
    '/ai-policy',
    '/support',
  ];

  return [...new Set(paths)].map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: new Date('2026-07-16'),
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : path.startsWith('/report') || path === '/pricing' ? 0.8 : 0.7,
  }));
}
