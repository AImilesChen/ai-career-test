'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AuthControls } from './AuthControls';
import { trackCareerEvent } from '@/lib/analytics';

type ResourceIcon = 'compass' | 'growth' | 'template' | 'checker' | 'resume' | 'letter' | 'prep' | 'practice';
type AnalyticsPlacement = 'desktop_header' | 'career_tools_menu';

type NavigationItem = {
  label: string;
  href: string;
  match: string;
  description?: string;
  icon?: ResourceIcon;
  analyticsPlacement?: AnalyticsPlacement;
};

type ResourceGroup = {
  label: 'CAREER' | 'RESUME' | 'INTERVIEW';
  tone: 'teal' | 'blue' | 'violet';
  items: NavigationItem[];
};

const primaryNavigation: NavigationItem[] = [
  { label: 'Free Career Test', href: '/test', match: '/test' },
  { label: 'Resume Checker', href: '/ats-resume-checker', match: '/ats-resume-checker' },
];

const resourceGroups: ResourceGroup[] = [
  {
    label: 'CAREER',
    tone: 'teal',
    items: [
      { label: 'Explore Careers', href: '/careers', match: '/careers', description: 'Browse reviewed career paths and entry routes.', icon: 'compass', analyticsPlacement: 'desktop_header' },
      { label: 'Career Coach', href: '/workspace?tab=coach&open=1', match: '/coach', description: 'Continue with a career report.', icon: 'growth' },
      { label: 'Job Matches', href: '/workspace?tab=jobs&open=1', match: '/job-feed', description: 'Explore roles related to your results.', icon: 'compass' },
      { label: 'Career Growth', href: '/growth', match: '/growth', description: 'Build a practical 30/90-day career action plan.', icon: 'growth', analyticsPlacement: 'career_tools_menu' },
    ],
  },
  {
    label: 'RESUME',
    tone: 'blue',
    items: [
      { label: 'Resume Templates', href: '/resume-templates', match: '/resume-templates', description: 'Compare 12 layouts built from 7 core templates.', icon: 'template', analyticsPlacement: 'career_tools_menu' },
      { label: 'ATS Resume Checker', href: '/ats-resume-checker', match: '/ats-resume-checker', description: 'Check how well your resume works with ATS screening.', icon: 'checker', analyticsPlacement: 'career_tools_menu' },
      { label: 'Resume Builder', href: '/workspace/resumes/new', match: '/workspace/resumes', description: 'Create and export a private, evidence-based resume.', icon: 'resume', analyticsPlacement: 'career_tools_menu' },
      { label: 'Cover Letter Builder', href: '/workspace/cover-letters/new', match: '/workspace/cover-letters', description: 'Draft a private cover letter for a specific role.', icon: 'letter', analyticsPlacement: 'career_tools_menu' },
    ],
  },
  {
    label: 'INTERVIEW',
    tone: 'violet',
    items: [
      { label: 'Interview Prep', href: '/interview-prep', match: '/interview-prep', description: 'Read reviewed interview questions and guidance.', icon: 'prep', analyticsPlacement: 'desktop_header' },
      { label: 'Mock Interview', href: '/workspace/mock-interviews', match: '/workspace/mock-interviews', description: 'Rehearse with text questions.', icon: 'practice' },
      { label: 'Salary Negotiation', href: '/workspace/negotiations', match: '/workspace/negotiations', description: 'Prepare for an offer.', icon: 'prep' },
      { label: 'Interview Practice', href: '/workspace/interview-practice', match: '/workspace/interview-practice', description: 'Choose one question or run a private mock interview.', icon: 'practice', analyticsPlacement: 'career_tools_menu' },
    ],
  },
];

const careerResources = resourceGroups.flatMap((group) => group.items);

function ResourceIconGraphic({ icon }: { icon: ResourceIcon }) {
  const paths: Record<ResourceIcon, ReactNode> = {
    compass: <><circle cx="12" cy="12" r="8" /><path d="m15 9-2 4-4 2 2-4 4-2Z" /></>,
    growth: <><path d="M5 19V9M12 19V5M19 19v-7" /><path d="m4 8 6-4 5 3 5-4" /></>,
    template: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 7h8M8 11h8M8 15h5" /></>,
    checker: <><path d="M4 5h10v14H4z" /><path d="m8 12 2 2 4-5M17 7h3v12h-8" /></>,
    resume: <><path d="M6 3h9l3 3v15H6z" /><path d="M14 3v4h4M9 11h6M9 15h6" /></>,
    letter: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
    prep: <><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h6M8 16h4" /></>,
    practice: <><path d="M12 3a5 5 0 0 0-5 5v3a5 5 0 0 0 10 0V8a5 5 0 0 0-5-5Z" /><path d="M4 11a8 8 0 0 0 16 0M12 19v3" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[icon]}</svg>;
}

export function Header() {
  const [open, setOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [mobileResourcesOpen, setMobileResourcesOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const resourcesMenu = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
    setResourcesOpen(false);
    setMobileResourcesOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!resourcesOpen) return;
    const closeResources = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') {
        setResourcesOpen(false);
        window.requestAnimationFrame(() => resourcesButton.current?.focus());
        return;
      }
      if (event.type === 'pointerdown' && !resourcesMenu.current?.contains(event.target as Node)) setResourcesOpen(false);
    };
    window.addEventListener('pointerdown', closeResources);
    window.addEventListener('keydown', closeResources);
    return () => {
      window.removeEventListener('pointerdown', closeResources);
      window.removeEventListener('keydown', closeResources);
    };
  }, [resourcesOpen]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const content = document.querySelector<HTMLElement>('#route-content');
    const footer = document.querySelector<HTMLElement>('#route-footer');
    document.body.style.overflow = 'hidden';
    content?.setAttribute('inert', '');
    footer?.setAttribute('inert', '');
    const targets = () => Array.from(drawer.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled])') ?? []);
    window.requestAnimationFrame(() => targets()[0]?.focus());
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMobileResourcesOpen(false);
        window.requestAnimationFrame(() => menuButton.current?.focus());
      }
      if (event.key === 'Tab') {
        const focusable = targets();
        if (!focusable.length) return;
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('keydown', close);
      document.body.style.overflow = previousOverflow;
      content?.removeAttribute('inert');
      footer?.removeAttribute('inert');
    };
  }, [open]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1280px)');
    const closeAtDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setOpen(false);
        setMobileResourcesOpen(false);
      } else {
        setResourcesOpen(false);
      }
    };
    desktop.addEventListener('change', closeAtDesktop);
    return () => desktop.removeEventListener('change', closeAtDesktop);
  }, []);

  const active = (match: string) => match === '/' ? pathname === '/' : pathname.startsWith(match);
  const resourcesActive = careerResources.some((item) => active(item.match));

  const desktopLink = (item: NavigationItem) => (
    <Link
      key={item.href}
      className="nav-link"
      href={item.href}
      prefetch={false}
      aria-current={item.match !== '/' && active(item.match) ? 'page' : undefined}
      onClick={() => trackCareerEvent('navigation_click', { destination: item.href, placement: 'desktop_header' })}
    >
      <span>{item.label}</span>
    </Link>
  );

  const mobileLink = (item: NavigationItem) => (
    <Link
      key={item.href}
      className="mobile-nav-link"
      href={item.href}
      prefetch={false}
      aria-current={item.match !== '/' && active(item.match) ? 'page' : undefined}
      onClick={() => { trackCareerEvent('navigation_click', { destination: item.href, placement: 'mobile_menu' }); setOpen(false); setMobileResourcesOpen(false); }}
    >
      {item.icon && <span className="mobile-resource-icon" aria-hidden="true"><ResourceIconGraphic icon={item.icon} /></span>}
      <span className="mobile-nav-copy">
        <strong>{item.label}</strong>
        {item.description && <small>{item.description}</small>}
      </span>
    </Link>
  );

  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link className="brand" href="/" prefetch={false} aria-label="AI Career Test home">
          <span className="brand-mark" aria-hidden="true">AI</span>
          <span>Career Test</span>
        </Link>
        <nav className="desktop main-nav" aria-label="Main navigation">
          {primaryNavigation.map(desktopLink)}
          <div className="career-resources-menu" ref={resourcesMenu}>
            <button
              ref={resourcesButton}
              type="button"
              className="nav-link nav-menu-trigger"
              aria-expanded={resourcesOpen}
              aria-controls="career-resources-popover"
              aria-current={resourcesActive ? 'page' : undefined}
              onClick={() => setResourcesOpen((current) => !current)}
            >
              <span>Career Resources</span>
              <span className="nav-chevron" aria-hidden="true">⌄</span>
            </button>
            {resourcesOpen && (
              <nav id="career-resources-popover" className="career-resources-popover" aria-label="Career resources">
                <div className="career-resources-heading">
                  <strong>Career Resources</strong>
                  <span>Explore, create, and prepare with tools for every step.</span>
                </div>
                <div className="career-resources-grid">
                  {resourceGroups.map((group) => {
                    const headingId = `career-resources-${group.label.toLowerCase()}-heading`;
                    return (
                      <section key={group.label} className={`career-resource-group career-resource-group-${group.tone}`} aria-labelledby={headingId}>
                        <h2 id={headingId}>{group.label}</h2>
                        <div className="career-resource-list">
                          {group.items.map((item) => (
                            <Link
                              key={item.href}
                              className="career-resource-link"
                              href={item.href}
                              prefetch={false}
                              aria-current={active(item.match) ? 'page' : undefined}
                              onClick={() => {
                                trackCareerEvent('navigation_click', { destination: item.href, placement: item.analyticsPlacement ?? 'career_tools_menu' });
                                setResourcesOpen(false);
                              }}
                            >
                              <span className="career-resource-icon" aria-hidden="true"><ResourceIconGraphic icon={item.icon as ResourceIcon} /></span>
                              <span className="career-resource-copy">
                                <strong>{item.label}</strong>
                                <small>{item.description}</small>
                              </span>
                            </Link>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </nav>
            )}
          </div>
          {desktopLink({ label: 'Pricing', href: '/pricing', match: '/pricing' })}
          {desktopLink({ label: 'Blog', href: '/blog', match: '/blog' })}
        </nav>
        <div className="desktop header-actions">
          <AuthControls />
        </div>
        <button
          ref={menuButton}
          className="mobile-menu-button"
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setOpen((current) => !current)}
        >
          <span aria-hidden="true">{open ? '×' : '☰'}</span>
          <span>Menu</span>
        </button>
      </div>
      {open && (
        <>
          <button className="mobile-nav-overlay" type="button" aria-label="Close navigation menu" onClick={() => { setOpen(false); setMobileResourcesOpen(false); menuButton.current?.focus(); }} />
          <nav ref={drawer} id="mobile-nav" aria-label="Mobile navigation" aria-modal="true" role="dialog" className="mobile-nav">
            <div className="shell mobile-nav-inner">
              <section className="mobile-nav-section" aria-labelledby="mobile-start-heading">
                <h2 id="mobile-start-heading">START HERE</h2>
                {mobileLink({ label: 'Free Career Test', href: '/test', match: '/test', description: 'Discover career directions that fit your strengths.' })}
                {mobileLink({ label: 'Free Resume Checker', href: '/ats-resume-checker', match: '/ats-resume-checker', description: 'Start with a free basic scan.' })}
              </section>
              <section className="mobile-nav-section mobile-resource-section" aria-labelledby="mobile-resources-heading">
                <button
                  type="button"
                  className="mobile-resource-trigger"
                  aria-expanded={mobileResourcesOpen}
                  aria-controls="mobile-career-resources"
                  onClick={() => setMobileResourcesOpen((current) => !current)}
                >
                  <span id="mobile-resources-heading">Career Resources</span>
                  <span className="nav-chevron" aria-hidden="true">⌄</span>
                </button>
                {mobileResourcesOpen && (
                  <div id="mobile-career-resources" className="mobile-resource-groups">
                    {resourceGroups.map((group) => (
                      <section key={group.label} className="mobile-resource-group" aria-label={group.label}>
                        <h3>{group.label}</h3>
                        {group.items.map(mobileLink)}
                      </section>
                    ))}
                  </div>
                )}
              </section>
              <section className="mobile-nav-section" aria-labelledby="mobile-more-heading">
                <h2 id="mobile-more-heading">MORE</h2>
                {mobileLink({ label: 'Pricing', href: '/pricing', match: '/pricing', description: 'Compare the Free, Full Report, and Resume Direction options.' })}
                {mobileLink({ label: 'Blog', href: '/blog', match: '/blog', description: 'Read practical, evidence-led career guidance.' })}
              </section>
              <div className="mobile-auth"><AuthControls /></div>
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
