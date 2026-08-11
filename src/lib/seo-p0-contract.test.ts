import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { publicPageMetadata, privatePageMetadata } from '@/lib/seo-metadata';
import { trustPages } from '@/lib/trust-pages';

describe('SEO P0 metadata and trust contracts', () => {
  it('builds complete page-specific OpenGraph and Twitter metadata', () => {
    const metadata = publicPageMetadata({
      title: 'Methodology | AI Career Test',
      description: 'How the assessment supports career self-exploration.',
      path: '/methodology',
      image: 'career',
    });

    expect(metadata).toMatchObject({
      title: { absolute: 'Methodology | AI Career Test' },
      alternates: { canonical: '/methodology' },
      openGraph: {
        title: 'Methodology | AI Career Test',
        url: '/methodology',
        images: [{ url: '/og/career-test.png', width: 1200, height: 630 }],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Methodology | AI Career Test',
        images: ['/og/career-test.png'],
      },
    });
  });

  it('keeps private pages noindex without identifying them as the homepage', () => {
    expect(privatePageMetadata('Private Interview Practice')).toMatchObject({
      title: { absolute: 'Private Interview Practice | AI Career Test' },
      robots: { index: false, follow: false },
      alternates: null,
      openGraph: null,
      twitter: null,
    });
  });

  it('publishes only truthful, bounded trust pages', () => {
    expect(Object.keys(trustPages).sort()).toEqual(['about', 'editorial-policy', 'methodology']);
    expect(trustPages.methodology.sections.map((section) => section.heading)).toEqual(expect.arrayContaining([
      'What the assessment considers',
      'How AI is used',
      'Limits and appropriate use',
      'Sources, review, and updates',
    ]));
    const methodology = JSON.stringify(trustPages.methodology);
    expect(methodology).toContain('self-exploration');
    expect(methodology).toContain('does not provide a psychological diagnosis');
    expect(methodology).toContain('not presented as a licensed standardized assessment or as scientifically validated');
    expect(methodology).toContain('does not');
  });

  it('keeps route content outside search-param suspense fallbacks', () => {
    const rootLayout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    const routeChrome = readFileSync(join(process.cwd(), 'src/components/RouteChrome.tsx'), 'utf8');
    expect(rootLayout).toContain('<RouteChrome>{children}</RouteChrome>');
    expect(rootLayout).not.toContain('fallback={<div id="route-content">{children}</div>}');
    expect(routeChrome.match(/<div id="route-content">\{children\}<\/div>/g)).toHaveLength(1);
  });

  it('does not publish a homepage canonical or social card from the root metadata boundary', () => {
    const rootLayout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(rootLayout).not.toContain("alternates: { canonical: '/' }");
    expect(rootLayout).not.toContain('openGraph:');
    expect(rootLayout).not.toContain('twitter:');
  });

  it('publishes llms guidance and sitemap-discoverable trust pages', () => {
    const llms = readFileSync(join(process.cwd(), 'public/llms.txt'), 'utf8');
    const sitemap = readFileSync(join(process.cwd(), 'src/app/sitemap.ts'), 'utf8');
    for (const path of ['/about', '/methodology', '/editorial-policy', '/support']) {
      expect(llms).toContain(`https://aicareertest.work${path}`);
      expect(sitemap).toContain(`'${path}'`);
    }
    expect(llms).toContain('Non-public and unstable routes');
  });

  it('ships four valid 1200 by 630 PNG social images', () => {
    for (const file of ['ai-career-test.png', 'career-test.png', 'ats-resume-checker.png', 'interview-prep.png']) {
      const image = readFileSync(join(process.cwd(), 'public/og', file));
      expect(image.subarray(1, 4).toString()).toBe('PNG');
      expect(image.readUInt32BE(16)).toBe(1200);
      expect(image.readUInt32BE(20)).toBe(630);
    }
  });
});
