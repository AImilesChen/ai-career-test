import { BLOG_CATEGORIES, isBlogEnabled } from '@/lib/blog/contract';
import { env } from '@/lib/server/env';
export const dynamic = 'force-dynamic';
export async function GET() { if (!isBlogEnabled(env().BLOG_ENABLED)) return Response.json({ error: { code: 'BLOG_DISABLED' } }, { status: 404 }); return Response.json({ categories: BLOG_CATEGORIES }); }
