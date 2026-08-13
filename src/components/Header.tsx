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

const careerResources: NavigationItem[] = [
  { label: 'Explore Careers', href: '/careers', match: '/careers', description: 'Discover career paths.', free: true },
  { label: 'Interview Prep', href: '/interview-prep', match: '/interview-prep', description: 'Practice for interviews.', free: true },
  { label: 'Resume Templates', href: '/resume-templates', match: '/resume-templates', description: 'Compare 12 layouts built from 7 core templates for free.', free: true },
  { label: 'ATS Resume Checker', href: '/ats-resume-checker', match: '/ats-resume-checker', description: 'Check how well your resume works with ATS screening.', free: true },
  { label: 'Resume Builder', href: '/workspace/resumes/new', match: '/workspace/resumes', description: 'Create and export a private, evidence-based resume.' },
  { label: 'Cover Letter Builder', href: '/workspace/cover-letters/new', match: '/workspace/cover-letters', description: 'Draft a private cover letter for a specific role.' },
  { label: 'Interview Practice', href: '/workspace/interview-practice', match: '/workspace/interview-practice', description: 'Choose one question or run a private mock interview.' },
  { label: 'Career Growth', href: '/growth', match: '/growth', description: 'Turn your career direction into a 30/90-day action plan.' },
];

const freeResources: NavigationItem[] = [
  { label: 'Explore Careers', href: '/careers', match: '/careers', description: 'Browse reviewed career paths and entry routes.', free: true },
  { label: 'Interview Prep', href: '/interview-prep', match: '/interview-prep', description: 'Read reviewed interview questions and guidance.', free: true },
  ...careerResources.slice(2, 4),
];

const privateTools = careerResources.slice(4);

export function Header() {
  const [open, setOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const toolsMenu = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
    setToolsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!toolsOpen) return;
    const closeTools = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') {
        setToolsOpen(false);
        window.requestAnimationFrame(() => toolsButton.current?.focus());
        return;
      }
      if (event instanceof PointerEvent && !toolsMenu.current?.contains(event.target as Node)) setToolsOpen(false);
    };
    window.addEventListener('pointerdown', closeTools);
    window.addEventListener('keydown', closeTools);
    return () => {
      window.removeEventListener('pointerdown', closeTools);
      window.removeEventListener('keydown', closeTools);
    };
  }, [toolsOpen]);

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
      if (event.matches) setOpen(false);
    };
    desktop.addEventListener('change', closeAtDesktop);
    return () => desktop.removeEventListener('change', closeAtDesktop);
  }, []);

  const active = (match: string) => match === '/' ? pathname === '/' : pathname.startsWith(match);
  const toolsActive = careerResources.some((item) => active(item.match));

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
      onClick={() => { trackCareerEvent('navigation_click', { destination: item.href, placement: 'mobile_menu' }); setOpen(false); }}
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
          <div className="career-tools-menu" ref={toolsMenu}>
            <button
              ref={toolsButton}
              type="button"
              className="nav-link nav-menu-trigger"
              aria-expanded={toolsOpen}
              aria-controls="career-tools-popover"
              aria-current={toolsActive ? 'page' : undefined}
              onClick={() => setToolsOpen((current) => !current)}
            >
              <span>Career Resources</span>
              <span className="nav-chevron" aria-hidden="true">⌄</span>
            </button>
            {toolsOpen && (
              <nav id="career-tools-popover" className="career-tools-popover" aria-label="Career resources">
                <div className="career-tools-heading">
                  <strong>Career Resources</strong>
                  <span>See what is available before you sign in.</span>
                </div>
                <div className="career-tools-grid">
                  {careerResources.map((item) => (
                    <Link key={item.href} className="career-tool-link" href={item.href} prefetch={false} onClick={() => { trackCareerEvent('navigation_click', { destination: item.href, placement: 'career_tools_menu' }); setToolsOpen(false); }}>
                      <span className="career-tool-title">
                        <strong>{item.label}</strong>
                        {item.free && <span className="nav-free-badge">Free</span>}
                      </span>
                      <small>{item.description}</small>
                    </Link>
                  ))}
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
          <button className="mobile-nav-overlay" type="button" aria-label="Close navigation menu" onClick={() => { setOpen(false); menuButton.current?.focus(); }} />
          <nav ref={drawer} id="mobile-nav" aria-label="Mobile navigation" aria-modal="true" role="dialog" className="mobile-nav">
            <div className="shell mobile-nav-inner">
              <section className="mobile-nav-section" aria-labelledby="mobile-start-heading">
                <h2 id="mobile-start-heading">START HERE</h2>
                {mobileLink({ label: 'Free Career Test', href: '/#how-it-works', match: '/', description: 'Discover career directions that fit your strengths.', free: true })}
              </section>
              <section className="mobile-nav-section" aria-labelledby="mobile-free-heading">
                <h2 id="mobile-free-heading">FREE RESOURCES</h2>
                {freeResources.map(mobileLink)}
              </section>
              <section className="mobile-nav-section" aria-labelledby="mobile-tools-heading">
                <h2 id="mobile-tools-heading">CAREER TOOLS</h2>
                {privateTools.map(mobileLink)}
              </section>
              <section className="mobile-nav-section" aria-labelledby="mobile-plans-heading">
                <h2 id="mobile-plans-heading">PLANS</h2>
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
