import { env } from './env';
import { BlogAccessError, blogPrivateHeaders, requireBlog, requireBlogWrite } from './blog-auth';
import type { BlogRole } from '@/lib/blog/contract';

const ROLES: BlogRole[] = ['editor', 'publisher', 'admin'];
const now = () => new Date().toISOString();

type AccessUser = { id: string; email?: string | null; name?: string | null };

export async function accessGet(request: Request): Promise<Response> {
  try {
    await requireBlog(request, 'manage_access');
    const rows = await env().DB.prepare("SELECT a.user_id,u.email AS account_email,u.name,a.role,a.status,a.granted_by,a.granted_at,a.revoked_by,a.revoked_at FROM blog_role_assignments a LEFT JOIN users u ON u.id=a.user_id UNION ALL SELECT g.activated_user_id AS user_id,g.account_email,NULL AS name,g.role,g.status,g.granted_by,g.granted_at,g.revoked_by,g.revoked_at FROM blog_role_email_grants g WHERE g.status='pending' ORDER BY account_email,role").all();
    return blogPrivateHeaders(Response.json({ assignments: rows.results || [] }));
  } catch (error) { return accessError(error); }
}

export async function accessPut(request: Request): Promise<Response> {
  try {
    const { session } = await requireBlog(request, 'manage_access');
    requireBlogWrite(request, session);
    const input = await request.json().catch(() => null) as { account_email?: string; roles?: string[] } | null;
    const accountEmail = input?.account_email?.trim().toLowerCase();
    const roles = [...new Set(input?.roles || [])];
    if (!accountEmail || roles.some((role) => !ROLES.includes(role as BlogRole))) {
      throw new BlogAccessError(400, 'INVALID_ACCESS_UPDATE', 'An existing Google account email and valid roles are required.');
    }
    const matches = await env().DB.prepare("SELECT id,email,name FROM users WHERE lower(email)=? AND provider='google' ORDER BY created_at DESC LIMIT 2").bind(accountEmail).all();
    const users = (matches.results || []) as AccessUser[];
    if (users.length > 1) throw new BlogAccessError(409, 'ACCOUNT_EMAIL_AMBIGUOUS', 'More than one Google account matches this email. Access was not changed.');
    const user = users[0] || null;
    if (!user) {
      const time = now();
      for (const role of ROLES) {
        if (roles.includes(role)) {
          await env().DB.prepare("INSERT INTO blog_role_email_grants(account_email,role,status,granted_by,granted_at,revoked_by,revoked_at,activated_user_id,activated_at) VALUES(?,?,'pending',?,?,NULL,NULL,NULL,NULL) ON CONFLICT(account_email,role) DO UPDATE SET status='pending',granted_by=excluded.granted_by,granted_at=excluded.granted_at,revoked_by=NULL,revoked_at=NULL,activated_user_id=NULL,activated_at=NULL")
            .bind(accountEmail, role, session.userId, time).run();
        } else {
          await env().DB.prepare("UPDATE blog_role_email_grants SET status='revoked',revoked_by=?,revoked_at=? WHERE account_email=? AND role=? AND status='pending'")
            .bind(session.userId, time, accountEmail, role).run();
        }
      }
      await env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'access_update','role_email_grant',?,?,?)")
        .bind(crypto.randomUUID(), session.userId, accountEmail, JSON.stringify({ roles, status: 'pending' }), time).run();
      return blogPrivateHeaders(Response.json({ user_id: null, account_email: accountEmail, name: null, roles, status: 'pending' }));
    }
    const userId = String(user.id);
    const bootstrap = (env().BLOG_ADMIN_USER_IDS || '').split(',').map((value) => value.trim()).filter(Boolean);
    if (!roles.includes('admin') && !bootstrap.includes(userId)) {
      const otherAdmin = await env().DB.prepare("SELECT user_id FROM blog_role_assignments WHERE role='admin' AND status='active' AND user_id<>? LIMIT 1").bind(userId).first();
      const otherBootstrap = bootstrap.some((id) => id !== userId);
      if (!otherAdmin && !otherBootstrap) throw new BlogAccessError(409, 'LAST_ADMIN_REQUIRED', 'The last effective Blog Admin cannot be revoked.');
    }
    const time = now();
    for (const role of ROLES) {
      if (roles.includes(role)) {
        await env().DB.prepare("INSERT INTO blog_role_assignments(user_id,role,status,granted_by,granted_at,revoked_by,revoked_at) VALUES(?,?,'active',?,?,NULL,NULL) ON CONFLICT(user_id,role) DO UPDATE SET status='active',granted_by=excluded.granted_by,granted_at=excluded.granted_at,revoked_by=NULL,revoked_at=NULL")
          .bind(userId, role, session.userId, time).run();
      } else {
        await env().DB.prepare("UPDATE blog_role_assignments SET status='revoked',revoked_by=?,revoked_at=? WHERE user_id=? AND role=? AND status='active'")
          .bind(session.userId, time, userId, role).run();
      }
    }
    await env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'access_update','role_assignment',?,?,?)")
      .bind(crypto.randomUUID(), session.userId, userId, JSON.stringify({ roles }), time).run();
    return blogPrivateHeaders(Response.json({ user_id: userId, account_email: user.email || accountEmail || null, name: user.name || null, roles }));
  } catch (error) { return accessError(error); }
}
function accessError(error: unknown): Response {
  const value = error instanceof BlogAccessError ? error : new BlogAccessError(503, 'BLOG_UNAVAILABLE', 'Blog operation unavailable.');
  return blogPrivateHeaders(Response.json({ error: { code: value.code, message: value.message } }, { status: value.status }));
}
