import type { Metadata } from 'next';
import './globals.css';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { ConsentAnalytics } from '@/components/ConsentAnalytics';
import { ConsentBanner } from '@/components/ConsentBanner';
import { siteUrl } from '@/lib/content';

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;
const ahrefsVerification = process.env.NEXT_PUBLIC_AHREFS_SITE_VERIFICATION || '77Jfx2qZwlY1VTOkIOzv2Q';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'AI Career Test — Discover Your Next Career Path', template: '%s | AI Career Test' },
  description: 'Take a 10-minute career test based on RIASEC, Big Five, work values, and AI-era skills.',
  applicationName: 'AI Career Test',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'AI Career Test',
    description: 'Explore career directions that fit your signals.',
    url: siteUrl,
    siteName: 'AI Career Test',
    type: 'website',
    images: [{ url: '/og-career-test.png', width: 1200, height: 630, alt: 'AI Career Test — discover your next career direction' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Career Test',
    description: 'Explore career directions that fit your signals.',
    images: ['/og-career-test.png'],
  },
  verification: {
    ...(googleVerification ? { google: googleVerification } : {}),
    other: {
      ...(bingVerification ? { 'msvalidate.01': bingVerification } : {}),
      ...(ahrefsVerification ? { 'ahrefs-site-verification': ahrefsVerification } : {}),
    },
  },
  icons: { icon: '/favicon.svg' },
};

const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'AI Career Test',
  url: siteUrl,
  email: 'support@aicareertest.work',
};
const websiteSchema = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'AI Career Test',
  url: siteUrl,
  description: 'Structured career self-exploration across interests, personality, values, and skills.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        {children}
        <Footer />
        <ConsentAnalytics />
        <ConsentBanner />
        <script type="application/ld+json">{JSON.stringify([websiteSchema, organizationSchema])}</script>
      </body>
    </html>
  );
}
