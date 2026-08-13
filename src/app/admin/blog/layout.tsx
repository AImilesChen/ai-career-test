import type { Metadata } from 'next';
import Link from 'next/link';
import '../../blog/blog.css';

export const metadata: Metadata = { title: 'Blog CMS', robots: { index: false, follow: false, noarchive: true } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="blog-admin-shell"><header className="blog-admin-header"><div className="shell blog-admin-header-row"><Link className="blog-admin-brand" href="/admin/blog"><span>AI</span><strong>AI Career Test Blog CMS</strong></Link><nav aria-label="Blog CMS"><Link href="/admin/blog">Articles</Link><Link href="/admin/blog/posts/new">New article</Link><Link href="/admin/blog/access">Access</Link><Link href="/blog">View Blog</Link></nav></div></header><main id="main" className="shell blog-admin-main">{children}</main></div>;
}
