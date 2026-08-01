import type { Metadata } from 'next';
import { AccessBadges } from '@/components/AccessBadges';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TrackedLink } from '@/components/TrackedLink';

export const metadata: Metadata = {
  title: 'Resume Templates',
  description: 'Compare Modern, Classic, and Minimal resume layouts before creating private application materials.',
  alternates: { canonical: '/resume-templates' },
};

const templates = [
  {
    id: 'modern',
    href: '/workspace/resumes/new?template=modern',
    name: 'Modern',
    fit: 'Clear hierarchy with a restrained accent for product, technology, and cross-functional roles.',
    structure: ['Strong role headline', 'Compact skills summary', 'Evidence-led experience bullets'],
  },
  {
    id: 'classic',
    href: '/workspace/resumes/new?template=classic',
    name: 'Classic',
    fit: 'A familiar single-column structure for operations, finance, administration, and traditional employers.',
    structure: ['Conventional section order', 'Readable monochrome styling', 'Direct chronology'],
  },
  {
    id: 'minimal',
    href: '/workspace/resumes/new?template=minimal',
    name: 'Minimal',
    fit: 'A low-decoration layout that keeps the focus on concise evidence and transferable skills.',
    structure: ['Generous spacing', 'Simple section labels', 'Content-first presentation'],
  },
] as const;

export default function ResumeTemplatesPage() {
  return <main id="main" className="journey-public"><ContentAnalytics contentType="resume_template" />
    <section className="journey-public-hero"><div className="shell">
      <p className="eyebrow">Career Toolkit</p>
      <h1 className="journey-title">Resume Templates</h1>
      <p>Compare the three PDF layouts supported by the private Resume Builder. Templates change presentation, not your evidence, claims, or qualifications.</p>
      <div className="template-access-intro"><AccessBadges free /><strong>Preview for free, then build privately</strong><span>Choose a layout below. Sign-in and pack access are checked only when you open the builder.</span></div>
    </div></section>
    <section className="section"><div className="shell">
      <div className="journey-card-grid">
        {templates.map((template) => <article className="journey-card" key={template.name}>
          <p className="eyebrow">PDF export layout</p><h2>{template.name}</h2><p>{template.fit}</p>
          <div className={`template-preview template-preview-${template.id}`} role="img" aria-label={`${template.name} resume layout preview`}>
            <span className="template-preview-name">YOUR NAME</span>
            <span className="template-preview-rule" />
            <span /><span /><span className="template-preview-short" />
            <strong>EXPERIENCE</strong><span /><span /><span className="template-preview-short" />
          </div>
          <h3>Structure</h3><ul>{template.structure.map((item) => <li key={item}>{item}</li>)}</ul>
          <div className="template-context-cta">
            <AccessBadges signIn plan="Resume Direction Pack" />
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'resume_template', destination: '/workspace/resumes/new', placement: 'template_card' }} className="btn btn-secondary" href={template.href}>Use {template.name}</TrackedLink>
          </div>
        </article>)}
      </div>
      <div className="journey-source-note"><strong>Access note:</strong> Previewing templates is free. Creating, saving, and exporting private resumes requires Google sign-in, an active Resume Direction Pack, and activation of its included 90-day Career Growth plan. Builder exports are private and retained for a limited period.</div>
    </div></section>
  </main>;
}
