export const BLOG_CATEGORIES = [
  { id: 'career-planning', slug: 'career-planning', name: 'Career Planning', description: 'Direction, skills and action planning.', sortOrder: 1 },
  { id: 'job-search', slug: 'job-search', name: 'Job Search', description: 'Job research and application strategy.', sortOrder: 2 },
  { id: 'resume', slug: 'resume', name: 'Resume', description: 'Credible resume writing and ATS basics.', sortOrder: 3 },
  { id: 'interview', slug: 'interview', name: 'Interview', description: 'Interview preparation and reflection.', sortOrder: 4 },
  { id: 'career-change', slug: 'career-change', name: 'Career Change', description: 'Transferable skills and realistic transitions.', sortOrder: 5 },
  { id: 'ai-future-of-work', slug: 'ai-future-of-work', name: 'AI & Future of Work', description: 'Sourced analysis of changing work.', sortOrder: 6 },
] as const;
export type BlogRole = 'editor' | 'publisher' | 'admin';
export type BlogAction = 'view' | 'edit' | 'submit' | 'publish' | 'unpublish' | 'archive' | 'restore' | 'manage_access';
export type BlogStatus = 'draft' | 'in_review' | 'scheduled' | 'published' | 'unpublished' | 'archived';
export type ValidationError = { field: string; code: string; message: string };
export function normalizeNewBlogPostInput(value: Record<string, unknown>): Record<string, unknown> {
  return {
    ...value,
    category_id: value.category_id || 'career-planning',
    tags_json: JSON.stringify(value.tags || []),
    author_name: value.author_name || null,
    author_bio: value.author_bio || null,
    cover_image_key: value.cover_image_key || null,
    cover_image_alt: value.cover_image_alt || null,
    seo_title: value.seo_title || null,
    meta_description: value.meta_description || null,
    og_title: value.og_title || null,
    og_description: value.og_description || null,
    og_image_key: value.og_image_key || null,
    primary_query_intent: value.primary_query_intent || null,
    intent_conflict_checked_at: value.intent_conflict_checked_at || null,
    disclaimer: value.disclaimer || null,
    sources_json: JSON.stringify(value.sources || []),
    related_post_ids_json: JSON.stringify(value.related_post_ids || []),
    related_existing_routes_json: JSON.stringify(value.related_existing_routes || []),
  };
}
const RESERVED = new Set(['admin', 'api', 'new', 'edit', 'preview', 'category', 'tag', 'page']);
const transitions: Record<BlogStatus, BlogStatus[]> = {
  draft: ['in_review', 'published', 'scheduled', 'archived'],
  in_review: ['draft', 'published', 'scheduled'],
  scheduled: ['draft', 'published'],
  // A published post may move its isolated working revision through review or
  // atomically replace the public pointer without taking the old revision down.
  published: ['in_review', 'scheduled', 'published', 'unpublished'],
  unpublished: ['draft', 'archived'],
  archived: ['draft'],
};
export function isBlogEnabled(value = process.env.BLOG_ENABLED): boolean { return value === 'true'; }
export function canBlog(roles: BlogRole[], action: BlogAction): boolean {
  if (roles.includes('admin')) return true;
  if (action === 'view') return roles.length > 0;
  if (['edit', 'submit'].includes(action)) return roles.includes('editor') || roles.includes('publisher');
  if (['publish', 'unpublish'].includes(action)) return roles.includes('publisher');
  return false;
}
export function transitionAllowed(from: BlogStatus, to: BlogStatus, roles: BlogRole[]): boolean {
  if (!transitions[from].includes(to)) return false;
  if (['published', 'scheduled', 'unpublished'].includes(to)) return canBlog(roles, 'publish');
  if (to === 'archived' || from === 'archived') return roles.includes('admin');
  return canBlog(roles, 'edit');
}
export function publicPostAvailability(post: { status: BlogStatus; publishedAt: string | null; publishedRevisionId: string | null }, now: Date): 200 | 404 | 410 {
  if (post.status === 'unpublished' && post.publishedRevisionId) return 410;
  return post.status === 'published' && !!post.publishedRevisionId && !!post.publishedAt && new Date(post.publishedAt) <= now ? 200 : 404;
}
export function mediaObjectKey(now: Date, assetId: string): string {
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(assetId)) throw new Error('Invalid Blog asset id');
  return `blog/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${assetId}`;
}
function escapeHtml(value: string): string { return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function inline(value: string): string {
  let out = escapeHtml(value).replace(/javascript\s*:/gi, 'blocked:');
  out = out.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+|\/(?!\/)[^\s)]*)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  return out;
}
export function renderSafeMarkdown(source: string): string {
  const lines = source.replace(/\r/g, '').split('\n'); const html: string[] = []; let list: 'ul' | 'ol' | null = null;
  const close = () => { if (list) { html.push(`</${list}>`); list = null; } };
  const addItem = (kind: 'ul' | 'ol', value: string) => { if (list !== kind) { close(); html.push(`<${kind}>`); list = kind; } html.push(`<li>${inline(value)}</li>`); };
  for (const raw of lines) {
    if (!raw.trim()) { close(); continue; }
    const heading = /^(#{2,4})\s+(.+)$/.exec(raw);
    if (heading) { close(); html.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`); continue; }
    const unorderedItem = /^[-*]\s+(.+)$/.exec(raw);
    if (unorderedItem) { addItem('ul', unorderedItem[1]); continue; }
    const orderedItem = /^\d+\.\s+(.+)$/.exec(raw);
    if (orderedItem) { addItem('ol', orderedItem[1]); continue; }
    close(); html.push(`<p>${inline(raw)}</p>`);
  }
  close(); return html.join('\n');
}
export function readingStats(source: string): { word_count: number; reading_time_minutes: number } {
  const readable = source
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*#`_>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const wordCount = readable ? readable.split(' ').filter(Boolean).length : 0;
  return { word_count: wordCount, reading_time_minutes: Math.max(1, Math.ceil(wordCount / 200)) };
}
const length = (value: unknown) => typeof value === 'string' ? [...value.trim()].length : 0;
export function validatePostInput(value: Record<string, unknown>, publish = false): ValidationError[] {
  const errors: ValidationError[] = [];
  const range = (field: string, min: number, max: number, required = true) => { const n = length(value[field]); if ((required && n < min) || n > max) errors.push({ field, code: 'INVALID_LENGTH', message: `${field} must contain ${min}-${max} characters.` }); };
  range('title', 10, 120); range('slug', 3, 100); range('excerpt', 50, 320); range('content_source', 1, 200000);
  const slug = String(value.slug || ''); if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || RESERVED.has(slug)) errors.push({ field: 'slug', code: 'INVALID_SLUG', message: 'Use a non-reserved lowercase slug.' });
  if (/<\/?(?:script|iframe|style|object|embed)|javascript:|\son\w+\s*=/i.test(String(value.content_source || ''))) errors.push({ field: 'content_source', code: 'UNSAFE_MARKDOWN', message: 'Raw executable HTML is not allowed.' });
  if (value.category_id && !BLOG_CATEGORIES.some((c) => c.id === value.category_id)) errors.push({ field: 'category_id', code: 'INVALID_CATEGORY', message: 'Choose a fixed Blog category.' });
  if (publish) {
    range('seo_title', 30, 60); range('meta_description', 120, 160); range('cover_image_key', 1, 200); range('cover_image_alt', 5, 160); range('author_name', 2, 80); range('primary_query_intent', 5, 300);
    if (!value.category_id) errors.push({ field: 'category_id', code: 'REQUIRED', message: 'Category is required.' });
    if (!value.intent_conflict_checked_at) errors.push({ field: 'intent_conflict_checked_at', code: 'REQUIRED', message: 'Intent conflict check is required.' });
    if (value.cover_image_key && !/^blog\/\d{4}\/\d{2}\/[A-Za-z0-9_-]{6,80}$/.test(String(value.cover_image_key))) errors.push({ field: 'cover_image_key', code: 'INVALID_BLOG_KEY', message: 'Cover must use the Blog media prefix.' });
  }
  return errors;
}
