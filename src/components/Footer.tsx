'use client';

import Link from 'next/link';
import { CONSENT_OPEN_EVENT } from '@/lib/consent';

const links = [
  ['Resume checker', '/ats-resume-checker'],
  ['Workspace', '/workspace'],
  ['Privacy', '/privacy'],
  ['Cookie Policy', '/cookie-policy'],
  ['Terms', '/terms'],
  ['Refunds', '/refund-policy'],
  ['Disclaimer', '/disclaimer'],
  ['AI Policy', '/ai-policy'],
] as const;

export function Footer() {
  function openCookieChoices() {
    window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
  }

  return (
    <footer style={{ borderTop: '1px solid var(--line)', background: 'var(--surface)', padding: '42px 0' }}>
      <div className="shell" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 24, alignItems: 'center' }}>
        <div>
          <strong className="brand" style={{ color: 'var(--teal)' }}>AI Career Test</strong>
          <p className="muted">© 2026 AI Career Test. Independent career exploration tool.</p>
        </div>
        <nav aria-label="Legal" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {links.map(([name, href]) => <Link className="btn" key={href} href={href}>{name}</Link>)}
          <button className="btn" type="button" onClick={openCookieChoices}>Cookie choices</button>
        </nav>
        <a className="btn" href="mailto:support@aicareertest.work">Support</a>
      </div>
    </footer>
  );
}
