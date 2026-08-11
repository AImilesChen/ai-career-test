import type { Metadata } from 'next';

export type OgImageCategory = 'brand' | 'career' | 'ats' | 'interview';

const images: Record<OgImageCategory, { url: string; alt: string }> = {
  brand: { url: '/og/ai-career-test.png', alt: 'AI Career Test — career exploration tools' },
  career: { url: '/og/career-test.png', alt: 'Career Test — explore explainable career directions' },
  ats: { url: '/og/ats-resume-checker.png', alt: 'ATS Resume Checker — private, evidence-based resume review' },
  interview: { url: '/og/interview-prep.png', alt: 'Interview Preparation — questions, intent, and evidence' },
};

export function publicPageMetadata(input: {
  title: string;
  description: string;
  path: string;
  image?: OgImageCategory;
  type?: 'website' | 'article';
  withBrand?: boolean;
}): Metadata {
  const image = images[input.image ?? 'brand'];
  const title = input.withBrand ? `${input.title} | AI Career Test` : input.title;
  return {
    title: { absolute: title },
    description: input.description,
    alternates: { canonical: input.path || '/' },
    openGraph: {
      title,
      description: input.description,
      url: input.path || '/',
      siteName: 'AI Career Test',
      type: input.type ?? 'website',
      images: [{ url: image.url, width: 1200, height: 630, alt: image.alt }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: input.description,
      images: [image.url],
    },
  };
}

export function privatePageMetadata(title: string, description?: string): Metadata {
  return {
    title: { absolute: `${title} | AI Career Test` },
    ...(description ? { description } : {}),
    robots: { index: false, follow: false },
    alternates: null,
    openGraph: null,
    twitter: null,
  };
}
