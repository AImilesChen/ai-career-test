'use client';

import { useEffect, useRef, useState } from 'react';
import { AccessBadges } from '@/components/AccessBadges';
import { TrackedLink } from '@/components/TrackedLink';
import type { ResumeTemplate } from '@/lib/resume-templates';

type TemplateFilter = 'all' | 'modern-business' | 'classic-formal' | 'technical' | 'career-change' | 'early-career';

type Template = {
  id: ResumeTemplate;
  href: string;
  name: string;
  category: string;
  filter: Exclude<TemplateFilter, 'all'>;
  fit: string;
  density: string;
  style: string;
  recommended?: boolean;
  structure: readonly string[];
  sample: { role: string; company: string; summary: string; achievement: string; skills: string };
};

const filters: readonly { id: TemplateFilter; label: string; shortLabel: string }[] = [
  { id: 'all', label: 'All templates', shortLabel: 'All' },
  { id: 'modern-business', label: 'Modern business', shortLabel: 'Modern business' },
  { id: 'classic-formal', label: 'Classic formal', shortLabel: 'Classic formal' },
  { id: 'technical', label: 'Technical', shortLabel: 'Technical' },
  { id: 'career-change', label: 'Career change', shortLabel: 'Career change' },
  { id: 'early-career', label: 'Early career', shortLabel: 'Early career' },
];

const templates: readonly Template[] = [
  {
    id: 'modern', href: '/workspace/resumes/new?template=modern', name: 'Modern Professional', category: 'Product & business', filter: 'modern-business',
    fit: 'For product, consulting, and cross-functional roles that need clear hierarchy without visual noise.', density: 'Balanced density', style: 'Teal accent', recommended: true,
    structure: ['Strong role headline', 'Compact skills summary', 'Evidence-led experience'],
    sample: { role: 'Senior Product Manager', company: 'Northstar Labs · 2021–Present', summary: 'Product leader translating customer evidence into focused launches.', achievement: 'Led a cross-functional launch that improved activation by 24%.', skills: 'Product strategy · Research · Analytics' },
  },
  {
    id: 'classic', href: '/workspace/resumes/new?template=classic', name: 'Classic Business', category: 'Finance & operations', filter: 'classic-formal',
    fit: 'For finance, administration, operations, and employers that expect familiar chronology.', density: 'Standard density', style: 'Monochrome',
    structure: ['Conventional section order', 'Readable type scale', 'Direct chronology'],
    sample: { role: 'Operations Manager', company: 'Meridian Group · 2019–Present', summary: 'Operations leader improving reliable delivery across distributed teams.', achievement: 'Reduced monthly close time by 18% through documented workflows.', skills: 'Operations · Planning · Process improvement' },
  },
  {
    id: 'minimal', href: '/workspace/resumes/new?template=minimal', name: 'Minimal Elegant', category: 'Client-facing roles', filter: 'modern-business',
    fit: 'For concise applications where generous spacing and calm presentation support strong evidence.', density: 'Open spacing', style: 'Warm gray',
    structure: ['Low-decoration header', 'Simple section labels', 'Content-first presentation'],
    sample: { role: 'Customer Success Lead', company: 'Fieldnote · 2020–Present', summary: 'Customer advocate focused on durable adoption and measurable outcomes.', achievement: 'Improved renewal readiness across a portfolio of 45 accounts.', skills: 'Customer success · Enablement · Retention' },
  },
  {
    id: 'executive', href: '/workspace/resumes/new?template=executive', name: 'Executive', category: 'Leadership', filter: 'classic-formal',
    fit: 'For directors and senior leaders who need strategic scope, ownership, and outcomes to lead.', density: 'Selective detail', style: 'Navy signature',
    structure: ['Leadership profile first', 'Outcome-led experience', 'Executive visual rhythm'],
    sample: { role: 'Director of Strategy', company: 'Aster Holdings · 2018–Present', summary: 'Strategy leader aligning investment, operations, and market expansion.', achievement: 'Directed a three-market launch with $8M in approved investment.', skills: 'Strategy · Portfolio planning · Leadership' },
  },
  {
    id: 'tech', href: '/workspace/resumes/new?template=tech', name: 'Tech Compact', category: 'Engineering & data', filter: 'technical',
    fit: 'For engineering and data candidates who need more verified projects and skills on each page.', density: 'Compact density', style: 'Cobalt accent',
    structure: ['Skills near the header', 'Compact project evidence', 'Dense but readable spacing'],
    sample: { role: 'Software Engineer', company: 'Signal Works · 2022–Present', summary: 'Backend engineer building observable services and reliable data paths.', achievement: 'Reduced API latency by 35% while maintaining documented SLOs.', skills: 'TypeScript · APIs · SQL · Observability' },
  },
  {
    id: 'career-switcher', href: '/workspace/resumes/new?template=career-switcher', name: 'Career Switcher', category: 'Changing direction', filter: 'career-change',
    fit: 'For candidates repositioning verified experience around transferable skills and a new target role.', density: 'Summary led', style: 'Plum accent',
    structure: ['Transferable profile first', 'Relevant skills bridge', 'Evidence over job-title matching'],
    sample: { role: 'Project Coordinator', company: 'Transitioning from education', summary: 'Facilitator applying planning, stakeholder, and delivery skills to project work.', achievement: 'Coordinated a 12-person program delivered on schedule across four teams.', skills: 'Planning · Facilitation · Stakeholders' },
  },
  {
    id: 'graduate', href: '/workspace/resumes/new?template=graduate', name: 'Graduate', category: 'Early career', filter: 'early-career',
    fit: 'For graduates and interns who need education, projects, and emerging evidence to carry the story.', density: 'Guided spacing', style: 'Forest accent',
    structure: ['Education and projects emphasized', 'Coursework kept secondary', 'Early evidence made scannable'],
    sample: { role: 'Marketing Graduate', company: 'State University · Class of 2026', summary: 'Early-career marketer with project evidence in research and campaign analysis.', achievement: 'Analyzed 1,200 survey responses for a capstone launch plan.', skills: 'Research · Campaigns · Data analysis' },
  },
  {
    id: 'contemporary-clean', href: '/workspace/resumes/new?template=contemporary-clean', name: 'Contemporary Clean', category: 'Versatile professional', filter: 'modern-business',
    fit: 'For general professional applications that need a current, spacious layout without looking overly styled.', density: 'Airy structure', style: 'Soft slate',
    structure: ['Quiet modern hierarchy', 'Flexible section balance', 'Clean universal presentation'],
    sample: { role: 'Program Manager', company: 'Harbor Systems · 2020–Present', summary: 'Program manager coordinating clear decisions across operations and product teams.', achievement: 'Delivered a portfolio of six initiatives with 92% on-time milestones.', skills: 'Programs · Operations · Stakeholders' },
  },
  {
    id: 'sales-impact', href: '/workspace/resumes/new?template=sales-impact', name: 'Sales Impact', category: 'Sales & growth', filter: 'modern-business',
    fit: 'For sales, partnerships, and growth candidates whose strongest evidence is revenue, pipeline, and conversion impact.', density: 'Metrics forward', style: 'Burgundy band',
    structure: ['Commercial result first', 'Prominent quantified wins', 'Fast account-level scanning'],
    sample: { role: 'Enterprise Account Executive', company: 'Arc Revenue · 2021–Present', summary: 'Enterprise seller building durable pipeline through disciplined discovery and account planning.', achievement: 'Closed $1.4M in new annual revenue at 118% of target.', skills: 'Enterprise sales · Pipeline · Negotiation' },
  },
  {
    id: 'project-portfolio', href: '/workspace/resumes/new?template=project-portfolio', name: 'Project Portfolio', category: 'Projects & delivery', filter: 'technical',
    fit: 'For product, design, consulting, and technical candidates who need selected projects to carry the evidence.', density: 'Split evidence', style: 'Indigo rail',
    structure: ['Project-led main column', 'Skills in a compact side column', 'Outcome and role shown together'],
    sample: { role: 'Product Designer', company: 'Independent portfolio · 2022–Present', summary: 'Designer turning research findings into accessible product flows and measurable outcomes.', achievement: 'Redesigned onboarding and increased first-task completion by 31%.', skills: 'Product design · Research · Prototyping' },
  },
  {
    id: 'academic-research', href: '/workspace/resumes/new?template=academic-research', name: 'Academic Research', category: 'Research & education', filter: 'classic-formal',
    fit: 'For research, policy, education, and graduate applications where education and rigorous project context matter.', density: 'Formal detail', style: 'Ink serif',
    structure: ['Education receives early emphasis', 'Research context stays readable', 'Conservative scholarly rhythm'],
    sample: { role: 'Research Associate', company: 'Civic Policy Institute · 2021–Present', summary: 'Mixed-methods researcher translating complex evidence into clear policy recommendations.', achievement: 'Co-authored a regional labor study using 18,000 anonymized records.', skills: 'Research methods · Policy · Statistics' },
  },
  {
    id: 'one-page-focus', href: '/workspace/resumes/new?template=one-page-focus', name: 'One-Page Focus', category: 'Concise experience', filter: 'technical',
    fit: 'For experienced candidates who need a dense one-page presentation with minimal decoration and no wasted space.', density: 'High density', style: 'Graphite edge',
    structure: ['Tight one-page rhythm', 'Compact skills alongside evidence', 'Short section transitions'],
    sample: { role: 'Data Operations Lead', company: 'Metric House · 2019–Present', summary: 'Operations lead improving data quality, reporting speed, and accountable delivery.', achievement: 'Cut weekly reporting time from nine hours to two through workflow automation.', skills: 'Data operations · SQL · Automation' },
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

function TemplateCta({ template, placement }: { template: Template; placement: 'template_card' | 'template_preview' }) {
  return <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'resume_template', destination: '/workspace/resumes/new', placement }} aria-label={`Use ${template.name}`} className="btn btn-primary" href={template.href}>{placement === 'template_card' ? 'Use template' : `Use ${template.name}`}</TrackedLink>;
}

export function TemplateSelector() {
  const [activeFilter, setActiveFilter] = useState<TemplateFilter>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const visibleTemplates = activeFilter === 'all' ? templates : templates.filter((template) => template.filter === activeFilter);

  useEffect(() => {
    if (!selectedTemplate) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedTemplate(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [selectedTemplate]);

  return <>
    <div className="template-filter-bar" role="group" aria-label="Filter resume templates by style">
      <span>Browse by style</span>
      {filters.map((filter) => <button aria-pressed={activeFilter === filter.id} className="template-filter-button" key={filter.id} onClick={() => setActiveFilter(filter.id)} type="button" aria-label={filter.label}>{filter.shortLabel}</button>)}
    </div>
    <p className="template-result-count" aria-live="polite">Showing {visibleTemplates.length} of {templates.length} templates</p>
    <div className="template-gallery">
      {visibleTemplates.map((template) => <article className={`template-card${template.recommended ? ' is-recommended' : ''}`} data-template-id={template.id} data-testid="template-card" id={`template-${template.id}`} key={template.id}>
        <div className="template-card-visual">
          <TemplatePreview template={template} />
          {template.recommended && <span className="template-recommended">Recommended</span>}
        </div>
        <div className="template-card-body">
          <p className="eyebrow">{template.category}</p>
          <h2>{template.name}</h2>
          <p className="template-fit">{template.fit}</p>
          <div className="template-traits"><span>ATS-friendly</span><span>{template.style}</span></div>
          <AccessBadges signIn plan="Resume Direction Pack" />
          <div className="template-card-actions">
            <button className="btn btn-secondary template-preview-trigger" onClick={() => setSelectedTemplate(template)} type="button"><span>Quick preview</span><span className="sr-only"> {template.name}</span></button>
            <TemplateCta template={template} placement="template_card" />
          </div>
        </div>
      </article>)}
    </div>
    {selectedTemplate && <div className="template-modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) setSelectedTemplate(null); }}>
      <section aria-label={`${selectedTemplate.name} template preview`} aria-modal="true" className="template-preview-dialog" role="dialog">
        <button aria-label="Close template preview" className="template-dialog-close" onClick={() => setSelectedTemplate(null)} ref={closeButtonRef} type="button">×</button>
        <div className="template-dialog-layout">
          <div className="template-dialog-stage"><TemplatePreview template={selectedTemplate} full /></div>
          <div className="template-dialog-details">
            <p className="eyebrow">{selectedTemplate.category}</p>
            <h2>{selectedTemplate.name}</h2>
            <p>{selectedTemplate.fit}</p>
            <div className="template-traits"><span>ATS-friendly</span><span>{selectedTemplate.density}</span><span>{selectedTemplate.style}</span></div>
            <div className="template-structure"><h3>Best when you want</h3><ul>{selectedTemplate.structure.map((item) => <li key={item}>{item}</li>)}</ul></div>
            <div className="template-context-cta"><AccessBadges signIn plan="Resume Direction Pack" /><TemplateCta template={selectedTemplate} placement="template_preview" /></div>
          </div>
        </div>
      </section>
    </div>}
  </>;
}
