'use client';

import Link from 'next/link';
import Image from 'next/image';
import { CONSENT_OPEN_EVENT } from '@/lib/consent';

const productLinks = [
  ['Free career test', '/test'],
  ['Explore careers', '/careers'],
  ['Interview prep', '/interview-prep'],
  ['Resume templates', '/resume-templates'],
  ['ATS resume checker', '/ats-resume-checker'],
  ['Sample report', '/report/sample'],
  ['Pricing', '/pricing'],
  ['Career Toolkit', '/workspace?tab=tools#career-toolkit'],
  ['My reports', '/workspace?tab=reports'],
  ['Saved jobs', '/workspace/saved-jobs'],
  ['Blog', '/blog'],
] as const;

const policyLinks = [
  ['About', '/about'],
  ['Methodology', '/methodology'],
  ['Editorial Policy', '/editorial-policy'],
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
    <footer className="site-footer">
      <div className="shell footer-grid">
        <section className="footer-brand" aria-labelledby="footer-brand-title">
          <Link className="brand" href="/" prefetch={false} id="footer-brand-title" aria-label="AI Career Test home">
            <Image src="/home/mark.webp" width={32} height={28} alt="" unoptimized/>
            <span>AI Career Test</span>
          </Link>
          <p>Structured career self-exploration built around your interests, values, personality, and practical strengths.</p>
          <p className="footer-disclaimer">Informational guidance only. Not employment, psychological, legal, or professional advice.</p>
        </section>
        <nav className="footer-column" aria-label="Product">
          <h2>Explore</h2>
          {productLinks.map(([name, href]) => <Link key={href} href={href} prefetch={false}>{name}</Link>)}
        </nav>
        <nav className="footer-column" aria-label="Policies">
          <h2>Trust & policies</h2>
          {policyLinks.map(([name, href]) => <Link key={href} href={href} prefetch={false}>{name}</Link>)}
        </nav>
        <section className="footer-column" aria-labelledby="footer-support-title">
          <h2 id="footer-support-title">Support</h2>
          <Link href="/support" prefetch={false}>Support center</Link>
          <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>
          <button className="footer-link-button" type="button" onClick={openCookieChoices}>Cookie choices</button>
          {process.env.NEXT_PUBLIC_PRO_PREVIEW === '1' ? <>
            <span>Single reports are one-time purchases</span>
            <span>Career Pro renews monthly until canceled</span>
          </> : <><span>One-time purchases only</span><span>No automatic renewal</span></>}
        </section>
      </div>
      <div className="shell footer-bottom">
        <span>© 2026 AI Career Test. Independent career exploration tool.</span>
        <span>Private by design · Evidence-led guidance</span>
      </div>
    </footer>
  );
}
