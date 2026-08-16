import { BlogAccessManager } from '@/components/blog/BlogAccessManager';

export default function Page() {
  return <section><header className="blog-admin-heading"><div><p className="eyebrow">Independent permissions</p><h1>Blog access</h1><p>Blog Admins assign Editor and Publisher roles by Google email. Pending roles activate automatically on first sign-in. Full-site Admin access is not inherited.</p></div></header><div className="blog-admin-card"><h2>Role boundaries</h2><div className="blog-role-grid"><article><strong>Editor</strong><p>Create and edit drafts, then submit them for review.</p></article><article><strong>Publisher</strong><p>Review, schedule, publish and unpublish approved articles.</p></article><article><strong>Blog Admin</strong><p>Manage Blog roles, archives and revision restoration.</p></article></div></div><BlogAccessManager /></section>;
}
