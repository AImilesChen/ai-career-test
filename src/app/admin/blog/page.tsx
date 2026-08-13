import Link from 'next/link';
import { BlogAdminList } from '@/components/blog/BlogAdminList';

export default function Page() {
  return <section><header className="blog-admin-heading"><div><p className="eyebrow">AI Career Test Blog CMS</p><h1>Blog publishing</h1><p>Create, review, schedule, publish, unpublish and restore articles without changing the rest of the site.</p></div><Link className="btn btn-primary" href="/admin/blog/posts/new">New article</Link></header><section className="blog-admin-card"><div className="blog-admin-section-heading"><div><h2>Articles</h2><p>Draft content remains private until an authorized Publisher releases it.</p></div></div><BlogAdminList /></section></section>;
}
