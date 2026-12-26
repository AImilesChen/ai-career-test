'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AuthControls } from './AuthControls';
import { trackCareerEvent } from '@/lib/analytics';

import Image from 'next/image';
import { resourceGroups, primaryNavigation, type NavigationItem } from './navigation';
import './site-navigation.css';

const more: NavigationItem[] = [
  { label: 'Sample report', href: '/report/sample', match: '/report/sample' },
  { label: 'Pricing', href: '/pricing', match: '/pricing' },
  { label: 'Blog', href: '/blog', match: '/blog' },
];
const shortcuts: NavigationItem[] = [
  { label: 'My reports', href: '/workspace?tab=reports', match: '/workspace?tab=reports' },
  { label: 'My toolkit', href: '/workspace?tab=tools#career-toolkit', match: '/workspace?tab=tools' },
  { label: 'How it works', href: '/#how', match: '/#how' },
  { label: 'FAQ', href: '/#faq', match: '/#faq' },
];
type ResourceIcon = NonNullable<NavigationItem['icon']>;
function ResourceIconGraphic({ icon }: { icon: ResourceIcon }) {
  const paths: Record<ResourceIcon, ReactNode> = {
    compass: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="m15 9-2 4-4 2 2-4 4-2Z" />
      </>
    ),
    growth: (
      <>
        <path d="M5 19V9M12 19V5M19 19v-7" />
        <path d="m4 8 6-4 5 3 5-4" />
      </>
    ),
    template: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h8M8 11h8M8 15h5" />
      </>
    ),
    checker: (
      <>
        <path d="M4 5h10v14H4z" />
        <path d="m8 12 2 2 4-5M17 7h3v12h-8" />
      </>
    ),
    resume: (
      <>
        <path d="M6 3h9l3 3v15H6z" />
        <path d="M14 3v4h4M9 11h6M9 15h6" />
      </>
    ),
    letter: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </>
    ),
    prep: (
      <>
        <path d="M5 4h14v16H5z" />
        <path d="M8 8h8M8 12h6M8 16h4" />
      </>
    ),
    practice: (
      <>
        <path d="M12 3a5 5 0 0 0-5 5v3a5 5 0 0 0 10 0V8a5 5 0 0 0-5-5Z" />
        <path d="M4 11a8 8 0 0 0 16 0M12 19v3" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[icon]}
    </svg>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [mobileResourcesOpen, setMobileResourcesOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const resourcesMenu = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const pathname = usePathname() || '/';

  useEffect(() => {
    setOpen(false);
    setResourcesOpen(false);
    setMobileResourcesOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!resourcesOpen) return;
    const closeResources = (event: PointerEvent | KeyboardEvent | FocusEvent) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') {
        setResourcesOpen(false);
        window.requestAnimationFrame(() => resourcesButton.current?.focus());
        return;
      }
      if (event.type !== 'keydown' && !resourcesMenu.current?.contains(event.target as Node))
        setResourcesOpen(false);
    };
    window.addEventListener('pointerdown', closeResources);
    window.addEventListener('focusin', closeResources);
    window.addEventListener('keydown', closeResources);
    return () => {
      window.removeEventListener('pointerdown', closeResources);
      window.removeEventListener('focusin', closeResources);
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
    const targets = () =>
      Array.from(
        drawer.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled])') ??
          [],
      );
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
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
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
    if (!window.matchMedia) return;
    const desktop = window.matchMedia('(min-width: 1060px)');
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

  const current = (item: NavigationItem) => {
    if (pathname === '/workspace' && (open || resourcesOpen)) {
      const tab = new URLSearchParams(window.location.search).get('tab') || 'reports';
      return (
        item.href.startsWith('/workspace?') &&
        new URLSearchParams(item.href.split('?')[1].split('#')[0]).get('tab') === tab
      );
    }
    return pathname === item.match || pathname.startsWith(item.match + '/');
  };
  const activeGroup = resourceGroups.some((group) => group.items.some(current)) || pathname === '/workspace';
  function closeDrawer() {
    setOpen(false);
    setMobileResourcesOpen(false);
    menuButton.current?.focus();
  }
  function link(item: NavigationItem, mobile = false) {
    const placement = mobile
      ? 'mobile_header'
      : item.analyticsPlacement ||
        (item.icon ? 'career_tools_menu' : pathname === '/' ? 'home_header' : 'desktop_header');
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        aria-current={current(item) ? 'page' : undefined}
        onClick={() => {
          trackCareerEvent('navigation_click', { destination: item.href, placement });
          setResourcesOpen(false);
          if (mobile) closeDrawer();
        }}
      >
        {item.icon && <ResourceIconGraphic icon={item.icon} />}
        <span>{item.label}</span>
      </Link>
    );
  }
  const groups = (mobile: boolean) => (
    <>
      <div className="site-tool-columns">
        {resourceGroups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h2>{group.label}</h2>
            {group.items.map((item) => link(item, mobile))}
          </section>
        ))}
      </div>
      <div className="site-quick">{shortcuts.map((item) => link(item, mobile))}</div>
    </>
  );
  const chevron = (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d="m3 6 5 5 5-5" />
    </svg>
  );
  return (
    <header className="site-nav5">
      <div className="site-bar">
        <Link className="site-brand" aria-label="AI Career Test home" href="/" prefetch={false}>
          <Image src="/home/mark.webp" width={38} height={33} alt="" unoptimized />
          AI Career Test
        </Link>
        <nav className="site-links" aria-label="Main navigation">
          {primaryNavigation.map((item) => link(item))}
          <div ref={resourcesMenu}>
            <button
              type="button"
              ref={resourcesButton}
              aria-expanded={resourcesOpen}
              aria-controls="tool-panel"
              data-active={activeGroup}
              onClick={() => setResourcesOpen((v) => !v)}
            >
              Career tools {chevron}
            </button>
            {resourcesOpen && (
              <nav id="tool-panel" aria-label="Career resources">
                {groups(false)}
              </nav>
            )}
          </div>
          {more.map((item) => link(item))}
        </nav>
        <div className="site-user">
          <AuthControls compact />
        </div>
        <button
          className="site-trigger"
          type="button"
          ref={menuButton}
          aria-label="Open navigation menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen(true)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width={24}
            height={24}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
      </div>
      {open && (
        <div
          className="site-shade"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <nav
            ref={drawer}
            id="mobile-nav"
            aria-label="Mobile navigation"
            aria-modal="true"
            role="dialog"
            className="site-drawer"
          >
            <div className="site-drawer-top">
              Menu
              <button aria-label="Close navigation menu" onClick={closeDrawer}>
                ×
              </button>
            </div>
            {primaryNavigation.map((item) => link(item, true))}
            <button
              type="button"
              aria-expanded={mobileResourcesOpen}
              aria-controls="drawer-tools"
              onClick={() => setMobileResourcesOpen((v) => !v)}
            >
              Career tools {chevron}
            </button>
            {mobileResourcesOpen && <div id="drawer-tools">{groups(true)}</div>}
            {more.map((item) => link(item, true))}
            <Link href="/workspace" prefetch={false} onClick={closeDrawer}>
              My workspace
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
