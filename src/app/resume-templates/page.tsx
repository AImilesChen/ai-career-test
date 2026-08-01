import type { Metadata } from 'next';
import { AccessBadges } from '@/components/AccessBadges';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TrackedLink } from '@/components/TrackedLink';
import type { ResumeTemplate } from '@/lib/resume-templates';

export const metadata: Metadata = {
  title: 'Resume Templates',
  description: 'Compare seven ATS-friendly resume layouts with realistic previews before creating private application materials.',
  alternates: { canonical: '/resume-templates' },
};

type Template = {
  id: ResumeTemplate;
  href: string;
  name: string;
  category: string;
  fit: string;
  density: string;
  style: string;
  recommended?: boolean;
  structure: readonly string[];
  sample: { role: string; company: string; summary: string; achievement: string; skills: string };
};

const templates: readonly Template[] = [
  {
    id: 'modern', href: '/workspace/resumes/new?template=modern', name: 'Modern Professional', category: 'Product & business',
    fit: 'For product, consulting, and cross-functional roles that need clear hierarchy without visual noise.', density: 'Balanced density', style: 'Teal accent', recommended: true,
    structure: ['Strong role headline', 'Compact skills summary', 'Evidence-led experience'],
    sample: { role: 'Senior Product Manager', company: 'Northstar Labs · 2021–Present', summary: 'Product leader translating customer evidence into focused launches.', achievement: 'Led a cross-functional launch that improved activation by 24%.', skills: 'Product strategy · Research · Analytics' },
  },
  {
    id: 'classic', href: '/workspace/resumes/new?template=classic', name: 'Classic Business', category: 'Finance & operations',
    fit: 'For finance, administration, operations, and employers that expect familiar chronology.', density: 'Standard density', style: 'Monochrome',
    structure: ['Conventional section order', 'Readable type scale', 'Direct chronology'],
    sample: { role: 'Operations Manager', company: 'Meridian Group · 2019–Present', summary: 'Operations leader improving reliable delivery across distributed teams.', achievement: 'Reduced monthly close time by 18% through documented workflows.', skills: 'Operations · Planning · Process improvement' },
  },
  {
    id: 'minimal', href: '/workspace/resumes/new?template=minimal', name: 'Minimal Elegant', category: 'Client-facing roles',
    fit: 'For concise applications where generous spacing and calm presentation support strong evidence.', density: 'Open spacing', style: 'Warm gray',
    structure: ['Low-decoration header', 'Simple section labels', 'Content-first presentation'],
    sample: { role: 'Customer Success Lead', company: 'Fieldnote · 2020–Present', summary: 'Customer advocate focused on durable adoption and measurable outcomes.', achievement: 'Improved renewal readiness across a portfolio of 45 accounts.', skills: 'Customer success · Enablement · Retention' },
  },
  {
    id: 'executive', href: '/workspace/resumes/new?template=executive', name: 'Executive', category: 'Leadership',
    fit: 'For directors and senior leaders who need strategic scope, ownership, and outcomes to lead.', density: 'Selective detail', style: 'Navy signature',
    structure: ['Leadership profile first', 'Outcome-led experience', 'Executive visual rhythm'],
    sample: { role: 'Director of Strategy', company: 'Aster Holdings · 2018–Present', summary: 'Strategy leader aligning investment, operations, and market expansion.', achievement: 'Directed a three-market launch with $8M in approved investment.', skills: 'Strategy · Portfolio planning · Leadership' },
  },
  {
    id: 'tech', href: '/workspace/resumes/new?template=tech', name: 'Tech Compact', category: 'Engineering & data',
    fit: 'For engineering and data candidates who need more verified projects and skills on each page.', density: 'Compact density', style: 'Cobalt accent',
    structure: ['Skills near the header', 'Compact project evidence', 'Dense but readable spacing'],
    sample: { role: 'Software Engineer', company: 'Signal Works · 2022–Present', summary: 'Backend engineer building observable services and reliable data paths.', achievement: 'Reduced API latency by 35% while maintaining documented SLOs.', skills: 'TypeScript · APIs · SQL · Observability' },
  },
  {
    id: 'career-switcher', href: '/workspace/resumes/new?template=career-switcher', name: 'Career Switcher', category: 'Changing direction',
    fit: 'For candidates repositioning verified experience around transferable skills and a new target role.', density: 'Summary led', style: 'Plum accent',
    structure: ['Transferable profile first', 'Relevant skills bridge', 'Evidence over job-title matching'],
    sample: { role: 'Project Coordinator', company: 'Transitioning from education', summary: 'Facilitator applying planning, stakeholder, and delivery skills to project work.', achievement: 'Coordinated a 12-person program delivered on schedule across four teams.', skills: 'Planning · Facilitation · Stakeholders' },
  },
  {
    id: 'graduate', href: '/workspace/resumes/new?template=graduate', name: 'Graduate', category: 'Early career',
    fit: 'For graduates and interns who need education, projects, and emerging evidence to carry the story.', density: 'Guided spacing', style: 'Forest accent',
    structure: ['Education and projects emphasized', 'Coursework kept secondary', 'Early evidence made scannable'],
    sample: { role: 'Marketing Graduate', company: 'State University · Class of 2026', summary: 'Early-career marketer with project evidence in research and campaign analysis.', achievement: 'Analyzed 1,200 survey responses for a capstone launch plan.', skills: 'Research · Campaigns · Data analysis' },
  },
];

function TemplatePreview({ template, full = false }: { template: Template; full?: boolean }) {
  return <div className={`template-preview template-preview-${template.id}${full ? ' template-preview-full' : ''}`} role="img" aria-label={`${template.name} realistic resume layout preview`}>
    <header className="template-document-head"><span className="template-preview-name">Jordan Lee</span><strong>{template.sample.role}</strong><small>jordan@example.com · Austin, TX · linkedin.com/in/jordan</small></header>
    <section className="template-document-summary"><b>PROFILE</b><p>{template.sample.summary}</p></section>
    <section className="template-document-experience"><b>EXPERIENCE</b><h4>{template.sample.role}</h4><small>{template.sample.company}</small><ul><li>{template.sample.achievement}</li><li>Partnered across functions using documented goals and evidence.</li></ul></section>
    <section className="template-document-skills"><b>SKILLS</b><p>{template.sample.skills}</p></section>
    <section className="template-document-education"><b>EDUCATION</b><p>B.A. Business &amp; Communication</p></section>
  </div>;
}

export default function ResumeTemplatesPage() {
  return <main id="main" className="journey-public"><ContentAnalytics contentType="resume_template" />
    <section className="journey-public-hero template-library-hero"><div className="shell">
      <p className="eyebrow">Career Toolkit</p>
      <h1 className="journey-title">Choose a resume layout that fits your story.</h1>
      <p>Compare seven distinct PDF layouts using realistic sample content. Every option remains ATS-friendly and changes presentation only—never your evidence, claims, or qualifications.</p>
      <div className="template-access-intro"><AccessBadges free /><strong>Preview for free, then build privately</strong><span>Choose a layout below. Google sign-in and an active Resume Direction Pack are required when you create, save, or export.</span></div>
    </div></section>
    <section className="section template-library"><div className="shell">
      <nav className="template-fit-guide" aria-label="Template fit guide"><span>Browse by goal</span><a href="#template-modern">Product</a><a href="#template-classic">Business</a><a href="#template-executive">Leadership</a><a href="#template-tech">Tech</a><a href="#template-career-switcher">Career change</a><a href="#template-graduate">Graduate</a></nav>
      <div className="template-gallery">
        {templates.map((template) => <article className={`template-card${template.recommended ? ' is-recommended' : ''}`} data-template-id={template.id} id={`template-${template.id}`} key={template.id}>
          <div className="template-card-top"><div><p className="eyebrow">{template.category}</p><h2>{template.name}</h2></div>{template.recommended && <span className="template-recommended">Recommended</span>}</div>
          <p className="template-fit">{template.fit}</p>
          <TemplatePreview template={template} />
          <div className="template-traits"><span>ATS-friendly</span><span>{template.density}</span><span>{template.style}</span></div>
          <details className="template-full-preview"><summary>View full preview</summary><div className="template-full-preview-stage"><TemplatePreview template={template} full /></div></details>
          <div className="template-structure"><h3>Best when you want</h3><ul>{template.structure.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div className="template-context-cta">
            <AccessBadges signIn plan="Resume Direction Pack" />
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'resume_template', destination: '/workspace/resumes/new', placement: 'template_card' }} className="btn btn-primary" href={template.href}>Use {template.name}</TrackedLink>
          </div>
        </article>)}
      </div>
      <div className="journey-source-note"><strong>Access note:</strong> Previewing templates is free. Creating, saving, and exporting private resumes requires Google sign-in, an active Resume Direction Pack, and activation of its included 90-day Career Growth plan. Builder exports are private and retained for a limited period.</div>
    </div></section>
  </main>;
}
