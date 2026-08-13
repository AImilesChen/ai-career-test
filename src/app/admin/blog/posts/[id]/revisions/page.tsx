import { BlogRevisionList } from '@/components/blog/BlogRevisionList';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <section><header className="blog-admin-heading"><div><p className="eyebrow">Immutable record</p><h1>Revision history</h1><p>Article {id}. Restoring a revision creates a new working draft and never replaces the published revision directly.</p></div></header><BlogRevisionList id={id} /></section>;
}
