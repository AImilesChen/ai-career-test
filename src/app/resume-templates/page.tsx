import type { Metadata } from 'next';
import { AccessBadges } from '@/components/AccessBadges';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TemplateSelector } from './TemplateSelector';

export const metadata: Metadata = {
  title: 'Resume Templates',
  description: 'Compare twelve ATS-friendly resume layouts with realistic previews before creating private application materials.',
  alternates: { canonical: '/resume-templates' },
};

export default function ResumeTemplatesPage() {
  return <main id="main" className="journey-public"><ContentAnalytics contentType="resume_template" />
    <section className="journey-public-hero template-library-hero"><div className="shell">
      <p className="eyebrow">Career Toolkit</p>
      <h1 className="journey-title">Choose a resume layout that fits your story.</h1>
      <p>Scan all twelve layouts at a glance, filter by style, then open a detailed preview before you choose. Every option remains ATS-friendly and changes presentation only—never your evidence, claims, or qualifications.</p>
      <div className="template-access-intro"><AccessBadges free /><strong>Preview for free, then build privately</strong><span>Google sign-in and an active Resume Direction Pack are required when you create, save, or export.</span></div>
    </div></section>
    <section className="section template-library"><div className="shell">
      <TemplateSelector />
      <div className="journey-source-note"><strong>Access note:</strong> Previewing templates is free. Creating, saving, and exporting private resumes requires Google sign-in, an active Resume Direction Pack, and activation of its included 90-day Career Growth plan. Builder exports are private and retained for a limited period.</div>
    </div></section>
  </main>;
}
