'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Suspense, useEffect } from 'react';
import { onBuilderLanding } from './builder/return';
import { usePathname, useSearchParams } from 'next/navigation';
import { ConsentBanner } from './ConsentBanner';
import { Header } from './Header';
import { Footer } from './Footer';
import { SessionProvider } from './SessionProvider';

type Mode = 'public' | 'assessment' | 'workspace';
const growthNavigationEnabled = process.env.NEXT_PUBLIC_GROWTH_ENABLED === 'true';

function routeMode(pathname: string): Mode {
  if (pathname === '/ats-resume-checker/sample') return 'public';
  if (pathname === '/test') return 'assessment';
  if (pathname.startsWith('/growth/share/')) return 'public';
  if (
    pathname.startsWith('/workspace') ||
    pathname === '/coach' ||
    pathname === '/job-feed' ||
    pathname.startsWith('/results/') ||
    pathname.startsWith('/ats-resume-checker/') ||
    pathname.startsWith('/growth')
  )
    return 'workspace';
  return 'public';
}

function AssessmentBar() {
  return (
    <header className="flow-header">
      <div className="shell flow-header-row">
        <Link className="brand" href="/" aria-label="Exit assessment and return home">
          <Image unoptimized src="/home/mark.webp" width={35} height={30} alt="" />
          AI Career Test
        </Link>
        <span>Career assessment</span>
        <Link className="flow-exit" href="/" aria-label="Exit assessment and return home">
          <span>Exit assessment</span>
          <span aria-hidden="true">×</span>
        </Link>
      </div>
    </header>
  );
}

function WorkspaceMobileNav({ pathname, workspaceTab }: { pathname: string; workspaceTab: string | null }) {
  return (
    <nav className="workspace-mobile-nav" aria-label="Workspace shortcuts">
      <Link href="/test">
        <span aria-hidden="true">◇</span>
        <span>Test</span>
      </Link>
      <Link
        href="/workspace?tab=tools#career-toolkit"
        aria-current={
          pathname.startsWith('/workspace/') || (pathname === '/workspace' && workspaceTab === 'tools')
            ? 'page'
            : undefined
        }
      >
        <span aria-hidden="true">＋</span>
        <span>Tools</span>
      </Link>
      <Link
        href="/workspace?tab=jobs"
        aria-current={
          pathname === '/job-feed' || (pathname === '/workspace' && workspaceTab === 'jobs')
            ? 'page'
            : undefined
        }
      >
        <span aria-hidden="true">□</span>
        <span>Jobs</span>
      </Link>
      {growthNavigationEnabled && (
        <Link href="/growth" aria-current={pathname.startsWith('/growth') ? 'page' : undefined}>
          <span aria-hidden="true">↗</span>
          <span>Growth</span>
        </Link>
      )}
      <Link
        href="/workspace"
        aria-current={
          pathname.startsWith('/results/') || (pathname === '/workspace' && workspaceTab === null)
            ? 'page'
            : undefined
        }
      >
        <span aria-hidden="true">▤</span>
        <span>Results</span>
      </Link>
    </nav>
  );
}

function WorkspaceMobileNavWithTab({ pathname }: { pathname: string }) {
  return <WorkspaceMobileNav pathname={pathname} workspaceTab={useSearchParams().get('tab')} />;
}

export function RouteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === '/pricing' || pathname === '/workspace') onBuilderLanding();
  }, [pathname]);
  const mode = routeMode(pathname);
  const content = <div id="route-content">{children}</div>;
  const scanReview = /^\/ats-resume-checker\/scan\/[^/]+\/?$/.test(pathname);
  if (pathname.startsWith('/results/') || scanReview) {
    return (
      <SessionProvider>
        {scanReview && <Header />}
        {content}
        <ConsentBanner inline />
      </SessionProvider>
    );
  }
  // The public sample needs no assessment, entitlement lookup or guest session.
  if (pathname === '/report/sample') {
    return (
      <>
        {content}
        <ConsentBanner inline />
      </>
    );
  }
  return (
    <SessionProvider>
      {mode === 'assessment' ? <AssessmentBar /> : <Header />}
      {content}
      {mode === 'public' && (
        <div id="route-footer">
          <Footer />
        </div>
      )}
      {mode === 'workspace' && pathname!=='/workspace/resumes/new' && !(process.env.NEXT_PUBLIC_PRO_PREVIEW==='1'&&pathname==='/workspace') && (
        <Suspense fallback={<WorkspaceMobileNav pathname={pathname} workspaceTab={null} />}>
          <WorkspaceMobileNavWithTab pathname={pathname} />
        </Suspense>
      )}
      <ConsentBanner inline={pathname === '/resume-builder' || pathname === '/workspace/resumes/new' || pathname === '/' || pathname === '/ats-resume-checker' || pathname === '/ats-resume-checker/sample' || (process.env.NEXT_PUBLIC_PRO_PREVIEW==='1' && (pathname==='/pricing'||pathname==='/workspace'))} />
    </SessionProvider>
  );
}
