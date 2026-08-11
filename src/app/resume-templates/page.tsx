import type { Metadata } from 'next';
import { AccessBadges } from '@/components/AccessBadges';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TemplateSelector } from './TemplateSelector';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { collectionPageSchema, serializeStructuredData } from '@/lib/structured-data';

export const metadata: Metadata = publicPageMetadata({
  title: 'Resume Templates',
  description: 'Compare twelve ATS-friendly resume layouts with realistic previews before creating private application materials.',
  path: '/resume-templates',
  image: 'ats',
  withBrand: true,
});

export default function ResumeTemplatesPage() {
  const schema = collectionPageSchema({
    name: 'Resume Templates',
    description: 'Compare twelve ATS-friendly resume layouts with realistic previews before creating private application materials.',
    path: '/resume-templates',
    items: [
      'Modern Professional',
      'Classic Business',
      'Minimal Elegant',
      'Executive',
      'Tech Compact',
      'Career Switcher',
      'Graduate',
      'Contemporary Clean',
      'Sales Impact',
      'Project Portfolio',
      'Academic Research',
      'Compact Focus',
    ].map((name) => ({ name })),
  });
  return <main id="main" className="journey-public"><ContentAnalytics contentType="resume_template" />
    <script type="application/ld+json">{serializeStructuredData(schema)}</script>
    <section className="journey-public-hero template-library-hero"><div className="shell">
      <p className="eyebrow">Career Toolkit</p>
      <h1 className="journey-title">Compare 12 ATS-friendly resume layouts.</h1>
      <p>Scan 12 selectable layouts built from 7 core ATS-safe templates, filter by style, then open a detailed preview. Presentation can change; your evidence, claims, and qualifications never do.</p>
      <div className="template-access-intro"><AccessBadges free /><strong>Preview for free, then build privately</strong><span>Your current account access is checked when you create, save, or export.</span></div>
    </div></section>
    <section className="section template-library"><div className="shell">
      <TemplateSelector />
      <div className="journey-source-note"><strong>Access note:</strong> Comparing all 12 layouts is free. Creating, saving, and exporting private resumes requires Google sign-in, verified Resume Direction Pack access, and activation of its included 90-day Career Growth plan. Builder exports are private and retained for a limited period.</div>
    </div></section>
  </main>;
}
