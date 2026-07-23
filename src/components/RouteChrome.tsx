'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Header } from './Header';
import { Footer } from './Footer';

type Mode = 'public' | 'assessment' | 'workspace';

function routeMode(pathname: string): Mode {
  if (pathname === '/test') return 'assessment';
  if (pathname === '/workspace' || pathname.startsWith('/results/') || pathname.startsWith('/ats-resume-checker/scan/')) return 'workspace';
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

function WorkspaceMobileNav({ pathname }: { pathname: string }) {
  return <nav className="workspace-mobile-nav" aria-label="Workspace shortcuts">
    <Link href="/test"><span aria-hidden="true">◇</span><span>Test</span></Link>
    <span aria-disabled="true"><span aria-hidden="true">○</span><span>Coach</span></span>
    <span aria-disabled="true"><span aria-hidden="true">□</span><span>Jobs</span></span>
    <Link href="/workspace" aria-current={pathname === '/workspace' || pathname.startsWith('/results/') ? 'page' : undefined}><span aria-hidden="true">▤</span><span>Results</span></Link>
  </nav>;
}

function WorkspaceBar({ pathname }: { pathname: string }) {
  const links = [
    ['My Reports', '/workspace'],
    ['Resume Tools', '/ats-resume-checker'],
  ] as const;
  return (
    <header className="workspace-header">
      <div className="shell workspace-header-row">
        <Link className="brand" href="/">AI Career Test</Link>
        <nav aria-label="Workspace navigation">
          {links.map(([label, href]) => <Link key={href} className="workspace-nav-link" aria-current={(href === '/workspace' ? pathname === href || pathname.startsWith('/results/') : pathname.startsWith(href)) ? 'page' : undefined} href={href}>{label}</Link>)}
          <span className="workspace-nav-unavailable" aria-disabled="true">Career Coach</span>
          <span className="workspace-nav-unavailable" aria-disabled="true">Job Feed</span>
        </nav>
        <Link className="btn btn-secondary workspace-home" href="/">Home</Link>
      </div>
    </header>
  );
}

export function RouteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const mode = routeMode(pathname);
  return (
    <>
      {mode === 'public' ? <Header /> : mode === 'assessment' ? <AssessmentBar /> : <WorkspaceBar pathname={pathname} />}
      <div id="route-content">{children}</div>
      {mode === 'public' && <div id="route-footer"><Footer /></div>}
      {mode === 'workspace' && <WorkspaceMobileNav pathname={pathname} />}
    </>
  );
}
