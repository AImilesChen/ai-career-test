import { BLOG_CATEGORIES, isBlogEnabled, publicPostAvailability, readingStats } from '@/lib/blog/contract';
import { env } from './env';

export class BlogError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export type PublicBlogPost = { id: string; title: string; slug: string; excerpt: string; content_html?: string; word_count: number; reading_time_minutes: number; category: { id: string; name: string; slug: string }; author_name: string; author_bio: string | null; cover_image_url: string; cover_image_alt: string; seo_title: string; meta_description: string; og_title: string | null; og_description: string | null; og_image_url: string | null; published_at: string; updated_at: string; disclaimer: string | null; sources: unknown[] };
const parse = <T>(value: unknown, fallback: T): T => { try { return JSON.parse(String(value)) as T; } catch { return fallback; } };
export function blogEnabled(): boolean { return isBlogEnabled(env().BLOG_ENABLED); }
export function publicMediaUrl(key: string): string { return `/v1/blog/media/${key.replace(/^blog\//, '')}`; }
function publicDto(row: Record<string, unknown>, includeContent = false): PublicBlogPost {
  const revision = parse<Record<string, unknown>>(row.snapshot_json, {}); const source = { ...row, ...revision }; const stats = readingStats(String(source.content_source || ''));
  return {
    id: String(row.id), title: String(source.title), slug: String(source.slug), excerpt: String(source.excerpt),
    ...(includeContent ? { content_html: String(source.content_html || '') } : {}), word_count: stats.word_count, reading_time_minutes: stats.reading_time_minutes,
    category: { id: String(source.category_id), name: String(row.category_name), slug: String(row.category_slug) },
    author_name: String(source.author_name), author_bio: source.author_bio ? String(source.author_bio) : null,
    cover_image_url: publicMediaUrl(String(source.cover_image_key)), cover_image_alt: String(source.cover_image_alt), seo_title: String(source.seo_title), meta_description: String(source.meta_description),
    og_title: source.og_title ? String(source.og_title) : null,
    og_description: source.og_description ? String(source.og_description) : null,
    og_image_url: source.og_image_key ? publicMediaUrl(String(source.og_image_key)) : null,
    published_at: String(row.published_at), updated_at: String(source.updated_at || row.updated_at), disclaimer: source.disclaimer ? String(source.disclaimer) : null, sources: parse(source.sources_json, []),
  };
}
export async function listPublicPosts(page: number, category?: string): Promise<{ posts: PublicBlogPost[]; page: number; total_pages: number }> {
  if (!blogEnabled()) throw new BlogError(404, 'BLOG_DISABLED', 'Not found.');
  if (!Number.isInteger(page) || page < 1) throw new BlogError(404, 'PAGE_NOT_FOUND', 'Not found.');
  if (category && !BLOG_CATEGORIES.some((c) => c.slug === category)) throw new BlogError(404, 'CATEGORY_NOT_FOUND', 'Not found.');
  const now = new Date().toISOString(); const where = "p.status = 'published' AND p.published_at <= ? AND p.published_revision_id IS NOT NULL" + (category ? " AND json_extract(r.snapshot_json,'$.category_id') = ?" : ''); const args = category ? [now, category] : [now];
  const count = await env().DB.prepare(`SELECT COUNT(*) total FROM blog_posts p JOIN blog_revisions r ON r.id=p.published_revision_id WHERE ${where}`).bind(...args).first();
  const totalPages = Math.max(1, Math.ceil(Number(count?.total || 0) / 12)); if (page > totalPages) throw new BlogError(404, 'PAGE_NOT_FOUND', 'Not found.');
  const rows = await env().DB.prepare(`SELECT p.*, c.name category_name, c.slug category_slug, r.snapshot_json FROM blog_posts p JOIN blog_revisions r ON r.id=p.published_revision_id JOIN blog_categories c ON c.id=json_extract(r.snapshot_json,'$.category_id') WHERE ${where} ORDER BY p.published_at DESC,p.id DESC LIMIT 12 OFFSET ?`).bind(...args, (page - 1) * 12).all();
  return { posts: (rows.results || []).map((r: Record<string, unknown>) => publicDto(r)), page, total_pages: totalPages };
}
export async function getPublicPost(slug: string): Promise<{ status: 200 | 404 | 410; post?: PublicBlogPost }> {
  if (!blogEnabled()) return { status: 404 };
  const row = await env().DB.prepare("SELECT p.*,c.name category_name,c.slug category_slug,r.snapshot_json FROM blog_posts p LEFT JOIN blog_revisions r ON r.id=p.published_revision_id LEFT JOIN blog_categories c ON c.id=json_extract(r.snapshot_json,'$.category_id') WHERE p.slug=? OR p.locked_slug=?").bind(slug, slug).first();
  if (!row) return { status: 404 }; const status = publicPostAvailability({ status: row.status, publishedAt: row.published_at, publishedRevisionId: row.published_revision_id }, new Date());
  return status === 200 ? { status, post: publicDto(row as Record<string, unknown>, true) } : { status };
}
