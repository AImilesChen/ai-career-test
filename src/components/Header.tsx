'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthControls } from './AuthControls';

export function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link className="brand" href="/">AI Career Test</Link>
        <nav className="desktop main-nav" aria-label="Main navigation"><Link className="btn" href="/#how-it-works">How it works</Link><Link className="btn" href="/ats-resume-checker">Resume checker</Link><Link className="btn" href="/report/sample">Sample report</Link><Link className="btn" href="/pricing">Pricing</Link></nav>
        <div className="desktop header-actions"><AuthControls /><Link className="btn btn-quiet" href="/workspace">Workspace</Link><Link className="btn btn-primary" href="/test">Start Free Test</Link></div>
        <button className="btn btn-secondary mobile-menu-button" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>Menu</button>
      </div>
      {open && <nav id="mobile-nav" aria-label="Mobile navigation" className="mobile-nav"><Link className="btn btn-secondary" href="/#how-it-works" onClick={() => setOpen(false)}>How it works</Link><Link className="btn btn-secondary" href="/ats-resume-checker" onClick={() => setOpen(false)}>Resume checker</Link><Link className="btn btn-secondary" href="/report/sample" onClick={() => setOpen(false)}>Sample report</Link><Link className="btn btn-secondary" href="/pricing" onClick={() => setOpen(false)}>Pricing</Link><Link className="btn btn-secondary" href="/workspace" onClick={() => setOpen(false)}>Workspace</Link><AuthControls /><Link className="btn btn-primary" href="/test" onClick={() => setOpen(false)}>Start Free Test</Link></nav>}
    </header>
  );
}
