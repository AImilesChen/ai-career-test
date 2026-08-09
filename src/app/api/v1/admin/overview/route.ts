import { requireAdmin, AdminAccessError } from '@/lib/server/admin-auth';
import { getAdminOverview } from '@/lib/server/admin-overview';
import { env } from '@/lib/server/env';
import { errorResponse, jsonResponse } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const environment = env();
    const overview = await getAdminOverview(environment.DB, environment as unknown as Record<string, unknown>);
    const response = jsonResponse(overview);
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  } catch (error) {
    if (error instanceof AdminAccessError) return errorResponse(error.message, error.status, error.code);
    return errorResponse('Admin overview unavailable.', 503, 'admin_overview_unavailable');
  }
}
