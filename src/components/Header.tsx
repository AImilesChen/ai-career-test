'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { AuthControls } from './AuthControls';

export function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link className="brand" href="/" aria-label="AI Career Test home">
          <Image className="brand-logo" src="/logo-mark.svg" alt="" width={40} height={40} priority />
          <span className="brand-wordmark">AI Career <span>Test</span></span>
        </Link>
        <nav className="desktop main-nav" aria-label="Main navigation"><Link className="btn" href="/#how-it-works">How it works</Link><Link className="btn" href="/report/sample">Sample report</Link><Link className="btn" href="/pricing">Pricing</Link></nav>
        <div className="desktop header-actions"><AuthControls /><Link className="btn btn-primary" href="/test">Start Free Test</Link></div>
        <button className="btn btn-secondary mobile-menu-button" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>Menu</button>
      </div>
      {open && <nav id="mobile-nav" aria-label="Mobile navigation" className="mobile-nav"><Link className="btn btn-secondary" href="/#how-it-works" onClick={() => setOpen(false)}>How it works</Link><Link className="btn btn-secondary" href="/report/sample" onClick={() => setOpen(false)}>Sample report</Link><Link className="btn btn-secondary" href="/pricing" onClick={() => setOpen(false)}>Pricing</Link><AuthControls /><Link className="btn btn-primary" href="/test" onClick={() => setOpen(false)}>Start Free Test</Link></nav>}
    </header>
  );
}
