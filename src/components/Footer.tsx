import Link from 'next/link';

const links = [
  ['Privacy', '/privacy'],
  ['Terms', '/terms'],
  ['Cookies', '/cookie-policy'],
  ['Refunds', '/refund-policy'],
  ['Disclaimer', '/disclaimer'],
  ['AI Policy', '/ai-policy'],
  ['Support', '/support'],
] as const;

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-row">
        <div>
          <strong className="brand">AI Career Test</strong>
          <p className="muted">© 2026 AI Career Test. Independent career exploration tool.</p>
        </div>
        <nav aria-label="Legal and support" className="footer-links">
          {links.map(([name, href]) => <Link className="btn" key={href} href={href}>{name}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
