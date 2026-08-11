import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PublicCatalogDetail, PublicCatalogPage } from '@/components/journey/PublicCatalog';
import {
  articlePageSchema,
  breadcrumbSchema,
  collectionPageSchema,
  pageSchema,
  serializeStructuredData,
  webApplicationSchema,
} from '@/lib/structured-data';

function schemasFrom(html: string): Array<Record<string, unknown>> {
  const matches = Array.from(html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g));
  return matches.flatMap((match) => {
    const value = JSON.parse(match[1].replaceAll('&quot;', '"')) as Record<string, unknown> | Array<Record<string, unknown>>;
    return Array.isArray(value) ? value : [value];
  });
}

describe('SEO P1 structured-data semantics', () => {
  it('builds bounded page types with canonical absolute URLs', () => {
    expect(pageSchema({ type: 'AboutPage', name: 'About AI Career Test', description: 'About the service.', path: '/about' })).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      name: 'About AI Career Test',
      url: 'https://aicareertest.work/about',
      isPartOf: { '@type': 'WebSite', name: 'AI Career Test', url: 'https://aicareertest.work' },
    });
    expect(pageSchema({ type: 'WebPage', name: 'Privacy Policy', description: 'Privacy.', path: '/privacy' })).not.toHaveProperty('offers');
  });

  it('describes only real web applications and truthful offers', () => {
    expect(webApplicationSchema({
      name: 'Free Career Test',
      description: 'A 40-question career self-exploration tool.',
      path: '/',
      offer: { price: '0.00', priceCurrency: 'USD', description: 'Free 40-question assessment and starter result' },
    })).toMatchObject({
      '@type': 'WebApplication',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: 'https://aicareertest.work',
      offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'USD' },
    });
  });

  it('keeps collection item schema aligned with visible catalog links', () => {
    const html = renderToStaticMarkup(<PublicCatalogPage kind="career" items={[
      { slug: 'data-analyst', title: 'Data Analyst', summary: 'Review evidence and explain patterns.' },
      { slug: 'ux-designer', title: 'UX Designer', summary: 'Research needs and improve experiences.' },
    ]} />);
    const text = schemasFrom(html).map((value) => JSON.stringify(value)).join(' ');
    expect(text).toContain('CollectionPage');
    expect(text).toContain('ItemList');
    expect(text).toContain('https://aicareertest.work/careers/data-analyst');
    expect(text).toContain('https://aicareertest.work/careers/ux-designer');
    const collection = schemasFrom(html).find((value) => value['@type'] === 'CollectionPage') as { mainEntity: { itemListElement: Array<{ item: string }> } };
    const schemaItems = collection.mainEntity.itemListElement.map((item) => item.item);
    const visibleItems = Array.from(html.matchAll(/href="(\/careers\/[^"]+)"/g), (match) => `https://aicareertest.work${match[1]}`);
    expect(schemaItems).toEqual(visibleItems);
  });

  it('models career detail pages as articles about a career term', () => {
    const html = renderToStaticMarkup(<PublicCatalogDetail
      kind="career"
      entry={{ slug: 'data-analyst', title: 'Data Analyst', summary: 'Review evidence and explain patterns.', published_at: '2026-07-20', reviewed_at: '2026-08-10', content_json: '{}' }}
      sources={[{ source_url: 'https://example.test/source', source_title: 'Reviewed source', license: 'CC BY 4.0', source_date: '2026-07-01', region: 'US' }]}
    />);
    const schemaText = schemasFrom(html).map((value) => JSON.stringify(value)).join(' ');
    expect(schemaText).toContain('"@type":"Article"');
    expect(schemaText).toContain('"about":{"@type":"DefinedTerm","name":"Data Analyst"');
    expect(schemaText).toContain('BreadcrumbList');
  });

  it('builds collection, article, and breadcrumb contracts without invented people', () => {
    expect(collectionPageSchema({ name: 'Resume Templates', description: 'Reviewed templates.', path: '/resume-templates', items: [{ name: 'Classic', path: '/resume-templates#classic' }] })).toMatchObject({ '@type': 'CollectionPage', mainEntity: { '@type': 'ItemList', numberOfItems: 1 } });
    expect(collectionPageSchema({ name: 'Resume Templates', description: 'Reviewed templates.', path: '/resume-templates', items: [{ name: 'Classic' }] })).toMatchObject({ mainEntity: { itemListElement: [{ item: { '@type': 'Thing', name: 'Classic' } }] } });
    expect(articlePageSchema({ headline: 'Sample Complete Career Report', description: 'Illustrative sample.', path: '/report/sample', type: 'Report' })).toMatchObject({
      '@type': 'Report',
      author: { '@type': 'Organization', name: 'AI Career Test' },
      publisher: { '@type': 'Organization', name: 'AI Career Test' },
    });
    expect(breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Methodology', path: '/methodology' }])).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://aicareertest.work' },
        { '@type': 'ListItem', position: 2, name: 'Methodology', item: 'https://aicareertest.work/methodology' },
      ],
    });
    expect(serializeStructuredData({ text: '</script><script>alert(1)</script>' })).not.toContain('</script>');
  });
});
