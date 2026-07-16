import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/v1/', '/test', '/results/', '/checkout', '/auth-error'],
    }],
    sitemap: 'https://aicareertest.work/sitemap.xml',
    host: 'https://aicareertest.work',
  };
}
