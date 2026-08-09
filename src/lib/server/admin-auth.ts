import { env } from './env';
import { getSession, type Session } from './session';

export class AdminAccessError extends Error {
  constructor(public readonly status: 401 | 403, public readonly code: 'authentication_required' | 'admin_forbidden') {
    super(code);
  }
}

export function configuredAdminIds(raw: string | undefined): Set<string> {
  return new Set((raw || '').split(',').map((value) => value.trim()).filter(Boolean));
}

export function isAdminUser(userId: string | null, raw: string | undefined): boolean {
  return Boolean(userId && configuredAdminIds(raw).has(userId));
}

export async function requireAdmin(request: Request): Promise<Session & { userId: string }> {
  const session = await getSession(request);
  if (!session?.userId) throw new AdminAccessError(401, 'authentication_required');
  if (!isAdminUser(session.userId, env().ADMIN_USER_IDS)) throw new AdminAccessError(403, 'admin_forbidden');
  return session as Session & { userId: string };
}

export function maskEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const [local, domain] = value.split('@');
  if (!local || !domain) return null;
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, Math.min(6, local.length - 2)))}@${domain}`;
}

export function safeReference(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return value.length <= 12 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`;
}
