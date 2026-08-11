import { siteUrl } from '@/lib/content';

type PageType = 'WebPage' | 'AboutPage' | 'ContactPage';
type ArticleType = 'Article' | 'Report';
type OfferInput = { price: string; priceCurrency: string; description: string };
type CollectionItem = { name: string; path?: string; description?: string };
type BreadcrumbItem = { name: string; path: string };

const organization = {
  '@type': 'Organization',
  name: 'AI Career Test',
  url: siteUrl,
} as const;

const website = {
  '@type': 'WebSite',
  name: 'AI Career Test',
  url: siteUrl,
} as const;

export function absoluteUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return path === '/' ? siteUrl : `${siteUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

export function pageSchema(input: {
  type: PageType;
  name: string;
  description: string;
  path: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': input.type,
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    isPartOf: website,
    publisher: organization,
  };
}

export function webApplicationSchema(input: {
  name: string;
  description: string;
  path: string;
  offer?: OfferInput;
  applicationCategory?: 'EducationalApplication' | 'BusinessApplication';
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    applicationCategory: input.applicationCategory ?? 'EducationalApplication',
    operatingSystem: 'Web',
    provider: organization,
    ...(input.offer ? {
      offers: {
        '@type': 'Offer',
        price: input.offer.price,
        priceCurrency: input.offer.priceCurrency,
        description: input.offer.description,
      },
    } : {}),
  };
}

export function collectionPageSchema(input: {
  name: string;
  description: string;
  path: string;
  items: CollectionItem[];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    isPartOf: website,
    publisher: organization,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: input.items.length,
      itemListElement: input.items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: item.path
          ? absoluteUrl(item.path)
          : { '@type': 'Thing', name: item.name, ...(item.description ? { description: item.description } : {}) },
        ...(item.description ? { description: item.description } : {}),
      })),
    },
  };
}

export function articlePageSchema(input: {
  headline: string;
  description: string;
  path: string;
  type?: ArticleType;
  datePublished?: string;
  dateModified?: string;
  citations?: string[];
  about?: { name: string; path?: string };
}) {
  return {
    '@context': 'https://schema.org',
    '@type': input.type ?? 'Article',
    headline: input.headline,
    description: input.description,
    url: absoluteUrl(input.path),
    mainEntityOfPage: absoluteUrl(input.path),
    author: organization,
    publisher: organization,
    isPartOf: website,
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    ...(input.citations?.length ? { citation: input.citations } : {}),
    ...(input.about ? {
      about: {
        '@type': 'DefinedTerm',
        name: input.about.name,
        ...(input.about.path ? { url: absoluteUrl(input.about.path) } : {}),
      },
    } : {}),
  };
}

export function breadcrumbSchema(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function serializeStructuredData(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}
