import { listPublicCatalog } from '@/lib/server/journey-catalog';
import { mapJourneyError } from '@/lib/server/journey';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const body = await listPublicCatalog('interview', { q: url.searchParams.get('q') || undefined, group: url.searchParams.get('group') || undefined, page: url.searchParams.get('page') || undefined });
    return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) { return mapJourneyError(error); }
}
