import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const source = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');

describe('product discoverability and offer contract', () => {
  it('discloses every shipped private tool and inherited report benefit in the Resume Direction Pack', () => {
    const pricing = source('src/components/PricingCards.tsx');
    for (const label of ['Everything in Full Career Report', 'Resume Builder', 'Cover Letter Builder', 'Interview Practice', 'Text Mock Interviews', 'Negotiation Planner', 'Resume Templates']) {
      expect(pricing).toContain(label);
    }
    for (const inherited of ['Read your career report online and download the PDF', '5 structured Career Coach sessions', 'Job Feed for matched career directions']) {
      expect(pricing.split(inherited)).toHaveLength(3);
    }
    expect(pricing).toContain('after activating the included 90-day Career Growth plan');
    expect(pricing).toContain('For career clarity');
    expect(pricing).toContain('For active job search');
    expect(pricing).not.toContain('Most popular');
  });

  it('keeps the Full Career Report offer aligned to report-only access', () => {
    const pricing = source('src/components/PricingCards.tsx');
    for (const label of ['30-day Career Growth plan', '5 structured Career Coach sessions', 'Job Feed']) {
      expect(pricing).toContain(label);
    }
  });

  it('makes the launch-ready public resources discoverable from header, home, footer, and results', () => {
    const header = source('src/components/Header.tsx');
    const home = source('src/components/HomepageSections.tsx');
    const footer = source('src/components/Footer.tsx');
    const result = source('src/components/ResultView.tsx');
    expect(header).toContain("from './navigation'");
    expect(header).toContain('resourceGroups.map');
    const links = source('src/components/navigation.ts');
    expect(links).toContain("href: '/resume-templates'");
    expect(home).toContain('/resume-templates');
    for (const route of ['/careers', '/interview-prep']) {
      expect(links).toContain(`href: '${route}'`);
      expect(home).toContain(route);
      expect(footer).toContain(route);
      expect(result).toContain(route);
    }
    for (const route of ['/workspace/resumes/new', '/workspace/cover-letters/new', '/workspace/mock-interviews/new']) {
      expect(home).toContain(route);
    }
  });

  it('keeps the desktop and mobile navigation breakpoint aligned to prevent header overflow', () => {
    const header = source('src/components/Header.tsx');
    const css = source('src/components/site-navigation.css');
    expect(header).toContain("import './site-navigation.css'");
    expect(header).toContain("matchMedia('(min-width: 1060px)')");
    expect(css).toMatch(/@media \(max-width: 1059px\)\s*\{\s*\.site-links\s*\{\s*display: none/);
    expect(css).toContain('width: min(100%, 840px)');
    expect(css).toContain('grid-template-columns: repeat(3, 1fr)');
    expect(css).toContain('width: min(92vw, 390px)');
  });

  it('uses workspace chrome for every nested private tool route', () => {
    const chrome = source('src/components/RouteChrome.tsx');
    const workspace = source('src/components/resume/ResumeWorkspace.tsx');
    const footer = source('src/components/Footer.tsx');
    expect(chrome).toContain("pathname.startsWith('/workspace')");
    expect(chrome).toContain('/workspace?tab=tools#career-toolkit');
    expect(chrome).toContain("workspaceTab === 'tools'");
    expect(chrome).toContain("workspaceTab === null");
    expect(workspace).toContain("['tools', 'Career Toolkit']");
    expect(workspace).toContain("requestedTab === 'tools'");
    expect(workspace).toContain("tab === 'tools' && <section id=\"workspace-tools\"");
    expect(workspace).toContain('id="career-toolkit"');
    expect(footer).toContain("['Career Toolkit', '/workspace?tab=tools#career-toolkit']");
  });

  it('provides a signed-in career toolkit with all private tool entries', () => {
    const workspace = source('src/components/resume/ResumeWorkspace.tsx');
    for (const route of ['/workspace/resumes', '/workspace/cover-letters', '/workspace/interview-practice', '/workspace/mock-interviews', '/workspace/negotiations']) {
      expect(workspace).toContain(route);
    }
    expect(workspace).toContain('/resume-templates');
    expect(workspace).toContain('Career Toolkit');
    expect(workspace).toContain('id={`workspace-tab-${key}`}');
    for (const tab of ['reports', 'tools', 'resume', 'growth', 'coach', 'jobs']) {
      expect(workspace).toContain(`id="workspace-${tab}"`);
      expect(workspace).toContain(`aria-labelledby="workspace-tab-${tab}"`);
    }
    expect(workspace).toContain('5 ATS exports');
    expect(workspace).not.toContain('3 re-scans · 5 exports');
  });

  it('connects assessment results to launch-ready templates and private tools', () => {
    const result = source('src/components/ResultView.tsx');
    for (const route of ['/resume-templates', '/workspace/resumes/new', '/workspace?tab=tools#career-toolkit']) {
      expect(result).toContain(route);
    }
    expect(result).toContain('href="/careers"');
    expect(result).toContain('href="/interview-prep"');
  });

  it('ships an independent seven-template public center connected through final PDF export', () => {
    const page = source('src/app/resume-templates/page.tsx');
    const selector = source('src/app/resume-templates/TemplateSelector.tsx');
    for (const template of ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate']) {
      expect(selector).toContain(`/workspace/resumes/new?template=${template}`);
    }
    expect(page).toContain('<TemplateSelector />');
    expect(selector).toContain('template-preview');
    expect(selector).toContain('role="img"');
    expect(selector).toContain('Quick preview');
    expect(selector).toContain('ATS-friendly');
    expect(page + selector).not.toContain('/workspace/cover-letters/new');
    expect(page + selector).not.toContain('Export limits shown on the Pricing page still apply');
    const builder = source('src/components/journey/PrivateResumeBuilder.tsx');
    expect(builder).toContain('template: selectedTemplate');
    expect(builder).toContain('returnTo={`/workspace/resumes/new?template=${selectedTemplate}${returnTo ?');
    const journeyServer = source('src/lib/server/journey-resume.ts');
    const legacyServer = source('src/lib/server/resume.ts');
    expect(journeyServer).toContain('isResumeTemplate(template)');
    expect(legacyServer).toContain('const template = body.template');
    expect(legacyServer).toContain('isResumeTemplate(template)');
  });

  it('keeps the catalog sitemap runtime-aware', () => {
    const sitemap = source('src/app/sitemap.ts');
    expect(sitemap).toContain("export const dynamic = 'force-dynamic'");
    expect(sitemap).toContain('listSitemapCatalogSlugs');
  });
});
