'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AuthControls } from './AuthControls';

const navigation = [
  { label: 'How it works', href: '/#how-it-works', match: '/' },
  { label: 'Resume checker', href: '/ats-resume-checker', match: '/ats-resume-checker' },
  { label: 'Sample report', href: '/report/sample', match: '/report/sample' },
  { label: 'Pricing', href: '/pricing', match: '/pricing' },
] as const;

export function Header() {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        window.requestAnimationFrame(() => menuButton.current?.focus());
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1221px)');
    const closeAtDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    desktop.addEventListener('change', closeAtDesktop);
    return () => desktop.removeEventListener('change', closeAtDesktop);
  }, []);

  const active = (match: string) => match === '/' ? pathname === '/' : pathname.startsWith(match);
  const navLinks = (mobile = false) => navigation.map((item) => (
    <Link
      key={item.href}
      className={mobile ? 'mobile-nav-link' : 'nav-link'}
      href={item.href}
      aria-current={item.match !== '/' && active(item.match) ? 'page' : undefined}
      onClick={mobile ? () => setOpen(false) : undefined}
    >
      {item.label}
    </Link>
  ));

  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link className="brand" href="/" aria-label="AI Career Test home">
          <span className="brand-mark" aria-hidden="true">AI</span>
          <span>Career Test</span>
        </Link>
        <nav className="desktop main-nav" aria-label="Main navigation">{navLinks()}</nav>
        <div className="desktop header-actions">
          <AuthControls />
          <Link className="btn btn-quiet" href="/workspace">Workspace</Link>
          <Link className="btn btn-primary" href="/test">Start Free Test</Link>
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
        <nav id="mobile-nav" aria-label="Mobile navigation" className="mobile-nav">
          <div className="shell mobile-nav-inner">
            {navLinks(true)}
            <Link className="mobile-nav-link" href="/workspace" onClick={() => setOpen(false)}>Workspace</Link>
            <div className="mobile-auth"><AuthControls /></div>
            <Link className="btn btn-primary" href="/test" onClick={() => setOpen(false)}>Start Free Test</Link>
          </div>
        </nav>
      )}
    </header>
  );
}
