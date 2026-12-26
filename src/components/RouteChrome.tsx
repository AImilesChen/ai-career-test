'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { HomeNav } from './home/Interactive';
import { ConsentBanner } from './ConsentBanner';
import { Header } from './Header';
import { Footer } from './Footer';
import { SessionProvider } from './SessionProvider';

type Mode = 'public' | 'assessment' | 'workspace';
const growthNavigationEnabled = process.env.NEXT_PUBLIC_GROWTH_ENABLED === 'true';

function routeMode(pathname: string): Mode {
  if (pathname === '/test') return 'assessment';
  if (pathname.startsWith('/growth/share/')) return 'public';
  if (pathname.startsWith('/workspace') || pathname === '/coach' || pathname === '/job-feed' || pathname.startsWith('/results/') || pathname.startsWith('/ats-resume-checker') || pathname.startsWith('/growth')) return 'workspace';
  return 'public';
}

function AssessmentBar() {
  return (
    <header className="flow-header">
      <div className="shell flow-header-row">
        <Link className="brand" href="/" aria-label="Exit assessment and return home">AI Career Test</Link>
        <span>Career assessment</span>
        <Link className="flow-exit" href="/" aria-label="Exit assessment and return home"><span>Exit assessment</span><span aria-hidden="true">×</span></Link>
      </div>
    </header>
  );
}

function WorkspaceMobileNav({ pathname, workspaceTab }: { pathname: string; workspaceTab: string | null }) {
  return <nav className="workspace-mobile-nav" aria-label="Workspace shortcuts">
    <Link href="/test"><span aria-hidden="true">◇</span><span>Test</span></Link>
    <Link href="/workspace?tab=tools#career-toolkit" aria-current={pathname.startsWith('/workspace/') || (pathname === '/workspace' && workspaceTab === 'tools') ? 'page' : undefined}><span aria-hidden="true">＋</span><span>Tools</span></Link>
    <Link href="/workspace?tab=jobs" aria-current={pathname === '/job-feed' || (pathname === '/workspace' && workspaceTab === 'jobs') ? 'page' : undefined}><span aria-hidden="true">□</span><span>Jobs</span></Link>
    {growthNavigationEnabled && <Link href="/growth" aria-current={pathname.startsWith('/growth') ? 'page' : undefined}><span aria-hidden="true">↗</span><span>Growth</span></Link>}
    <Link href="/workspace" aria-current={pathname.startsWith('/results/') || (pathname === '/workspace' && workspaceTab === null) ? 'page' : undefined}><span aria-hidden="true">▤</span><span>Results</span></Link>
  </nav>;
}

function WorkspaceBar({ pathname, workspaceTab }: { pathname: string; workspaceTab: string | null }) {
  const links = [
    { label: 'My Reports', href: '/workspace', current: pathname.startsWith('/results/') || (pathname === '/workspace' && workspaceTab === null) },
    { label: 'Career Toolkit', href: '/workspace?tab=tools#career-toolkit', current: pathname.startsWith('/workspace/') || (pathname === '/workspace' && workspaceTab === 'tools') },
    { label: 'ATS Checker', href: '/ats-resume-checker', current: pathname.startsWith('/ats-resume-checker') },
  ] as const;
  return (
    <header className="workspace-header">
      <div className="shell workspace-header-row">
        <Link className="brand" href="/">AI Career Test</Link>
        <nav aria-label="Workspace navigation">
          {links.map(({ label, href, current }) => <Link key={href} className="workspace-nav-link" aria-current={current ? 'page' : undefined} href={href}>{label}</Link>)}
          {growthNavigationEnabled && <Link className="workspace-nav-link" aria-current={pathname.startsWith('/growth') ? 'page' : undefined} href="/growth">Career Growth</Link>}
          <Link className="workspace-nav-link" aria-current={pathname === '/coach' || (pathname === '/workspace' && workspaceTab === 'coach') ? 'page' : undefined} href="/workspace?tab=coach">Career Coach</Link>
          <Link className="workspace-nav-link" aria-current={pathname === '/job-feed' || (pathname === '/workspace' && workspaceTab === 'jobs') ? 'page' : undefined} href="/workspace?tab=jobs">Job Feed</Link>
        </nav>
        <Link className="btn btn-secondary workspace-home" href="/">Home</Link>
      </div>
    </header>
  );
}

function WorkspaceBarWithTab({ pathname }: { pathname: string }) {
  return <WorkspaceBar pathname={pathname} workspaceTab={useSearchParams().get('tab')} />;
}

function WorkspaceMobileNavWithTab({ pathname }: { pathname: string }) {
  return <WorkspaceMobileNav pathname={pathname} workspaceTab={useSearchParams().get('tab')} />;
}

export function RouteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const mode = routeMode(pathname);
  if (pathname.startsWith('/results/')) {
    return <SessionProvider><div id="route-content">{children}</div><ConsentBanner inline /></SessionProvider>;
  }
  // The public sample needs no assessment, entitlement lookup or guest session.
  if (pathname === '/report/sample') {
    return <><div id="route-content">{children}</div><ConsentBanner inline /></>;
  }
  return (
    <SessionProvider>
      {pathname === '/' ? <HomeNav /> : mode === 'public' ? <Header /> : mode === 'assessment' ? <AssessmentBar /> : <Suspense fallback={<WorkspaceBar pathname={pathname} workspaceTab={null} />}><WorkspaceBarWithTab pathname={pathname} /></Suspense>}
      <div id="route-content">{children}</div>
      {mode === 'public' && <div id="route-footer"><Footer /></div>}
      {mode === 'workspace' && <Suspense fallback={<WorkspaceMobileNav pathname={pathname} workspaceTab={null} />}><WorkspaceMobileNavWithTab pathname={pathname} /></Suspense>}
      <ConsentBanner inline={pathname === '/'} />
    </SessionProvider>
  );
}
