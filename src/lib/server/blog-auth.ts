import { env } from './env';
import { getSession, type Session } from './session';
import { type BlogAction, type BlogRole, canBlog, isBlogEnabled } from '@/lib/blog/contract';

export class BlogAccessError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export function blogPrivateHeaders(response: Response): Response { response.headers.set('Cache-Control', 'private, no-store'); response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive'); response.headers.set('Referrer-Policy', 'no-referrer'); return response; }
export async function blogRoles(userId: string): Promise<BlogRole[]> {
  const bootstrap = (env().BLOG_ADMIN_USER_IDS || '').split(',').map((v) => v.trim()).filter(Boolean);
  const roles = new Set<BlogRole>(); if (bootstrap.includes(userId)) roles.add('admin');
  const result = await env().DB.prepare("SELECT role FROM blog_role_assignments WHERE user_id = ? AND status = 'active'").bind(userId).all();
  for (const row of result.results || []) if (['editor', 'publisher', 'admin'].includes(String(row.role))) roles.add(row.role as BlogRole);
  return [...roles];
}
export async function requireBlog(request: Request, action: BlogAction): Promise<{ session: Session; roles: BlogRole[] }> {
  if (!isBlogEnabled(env().BLOG_ENABLED)) throw new BlogAccessError(404, 'BLOG_DISABLED', 'Not found.');
  const session = await getSession(request); if (!session?.userId) throw new BlogAccessError(401, 'AUTH_REQUIRED', 'Sign in required.');
  const roles = await blogRoles(session.userId); if (!canBlog(roles, action)) throw new BlogAccessError(403, 'BLOG_ROLE_REQUIRED', 'Blog role required.');
  return { session, roles };
}
export function requireBlogWrite(request: Request, session: Session, idempotent = false): string | null {
  const token = request.headers.get('x-csrf-token'); if (!token || token !== session.csrfToken) throw new BlogAccessError(403, 'CSRF_INVALID', 'CSRF validation failed.');
  if (!idempotent) return null;
  const key = request.headers.get('idempotency-key'); if (!key || key.length > 120) throw new BlogAccessError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key is required.');
  return key;
}
