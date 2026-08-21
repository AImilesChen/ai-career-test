'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AuthControls } from './AuthControls';
import { trackCareerEvent } from '@/lib/analytics';

type NavigationItem = {
  label: string;
  href: string;
  match: string;
  description?: string;
  free?: boolean;
};

const primaryNavigation: NavigationItem[] = [
  { label: 'Free Career Test', href: '/#how-it-works', match: '/' },
];

const discoveryResources: NavigationItem[] = [
  { label: 'Explore Careers', href: '/careers', match: '/careers', description: 'Browse reviewed career paths and entry routes.', free: true },
  { label: 'Interview Prep', href: '/interview-prep', match: '/interview-prep', description: 'Read reviewed interview questions and guidance.', free: true },
];

const careerTools: NavigationItem[] = [
  { label: 'Resume Templates', href: '/resume-templates', match: '/resume-templates', description: 'Compare 12 layouts built from 7 core templates for free.', free: true },
  { label: 'ATS Resume Checker', href: '/ats-resume-checker', match: '/ats-resume-checker', description: 'Check how well your resume works with ATS screening.', free: true },
  { label: 'Resume Builder', href: '/workspace/resumes/new', match: '/workspace/resumes', description: 'Create and export a private, evidence-based resume.' },
  { label: 'Cover Letter Builder', href: '/workspace/cover-letters/new', match: '/workspace/cover-letters', description: 'Draft a private cover letter for a specific role.' },
  { label: 'Interview Practice', href: '/workspace/interview-practice', match: '/workspace/interview-practice', description: 'Choose one question or run a private mock interview.' },
  { label: 'Career Growth', href: '/growth', match: '/growth', description: 'Turn your career direction into a 30/90-day action plan.' },
];

const careerResources = [...discoveryResources, ...careerTools];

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
      {item.free && <span className="nav-free-badge">Free</span>}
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
      <span className="mobile-nav-copy">
        <strong>{item.label}</strong>
        {item.description && <small>{item.description}</small>}
      </span>
      {item.free && <span className="nav-free-badge">Free</span>}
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
                  <span>Discover options and open the tools you already use.</span>
                </div>
                <div className="career-resources-grid">
                  <section aria-labelledby="career-resources-discover-heading">
                    <h2 id="career-resources-discover-heading">DISCOVER</h2>
                    <div className="career-resource-list">
                      {discoveryResources.map((item) => (
                        <Link key={item.href} className="career-resource-link" href={item.href} prefetch={false} aria-current={active(item.match) ? 'page' : undefined} onClick={() => { trackCareerEvent('navigation_click', { destination: item.href, placement: 'desktop_header' }); setResourcesOpen(false); }}>
                          <span className="career-resource-title">
                            <strong>{item.label}</strong>
                            {item.free && <span className="nav-free-badge">Free</span>}
                          </span>
                          <small>{item.description}</small>
                        </Link>
                      ))}
                    </div>
                  </section>
                  <section aria-labelledby="career-resources-tools-heading">
                    <h2 id="career-resources-tools-heading">TOOLS</h2>
                    <div className="career-resource-list career-resource-tools-grid">
                      {careerTools.map((item) => (
                        <Link key={item.href} className="career-resource-link" href={item.href} prefetch={false} aria-current={active(item.match) ? 'page' : undefined} onClick={() => { trackCareerEvent('navigation_click', { destination: item.href, placement: 'career_tools_menu' }); setResourcesOpen(false); }}>
                          <span className="career-resource-title">
                            <strong>{item.label}</strong>
                            {item.free && <span className="nav-free-badge">Free</span>}
                          </span>
                          <small>{item.description}</small>
                        </Link>
                      ))}
                    </div>
                  </section>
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
          onClick={() => {
            if (open) setMobileResourcesOpen(false);
            setOpen(!open);
          }}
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
              {mobileLink({ label: 'Free Career Test', href: '/#how-it-works', match: '/', description: 'Discover career directions that fit your strengths.', free: true })}
              <section className="mobile-resources-section" aria-label="Career resources">
                <button
                  type="button"
                  className="mobile-resources-trigger"
                  aria-expanded={mobileResourcesOpen}
                  aria-controls="mobile-career-resources"
                  onClick={() => setMobileResourcesOpen((current) => !current)}
                >
                  <span>Career Resources</span>
                  <span className="nav-chevron" aria-hidden="true">⌄</span>
                </button>
                {mobileResourcesOpen && (
                  <div id="mobile-career-resources" className="mobile-resources-panel">
                    <h2>DISCOVER</h2>
                    {discoveryResources.map(mobileLink)}
                    <h2>TOOLS</h2>
                    {careerTools.map(mobileLink)}
                  </div>
                )}
              </section>
              {mobileLink({ label: 'Pricing', href: '/pricing', match: '/pricing', description: 'Compare the Free, Full Report, and Resume Direction options.' })}
              {mobileLink({ label: 'Blog', href: '/blog', match: '/blog', description: 'Read practical, evidence-led career guidance.' })}
              <div className="mobile-auth"><AuthControls /></div>
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
