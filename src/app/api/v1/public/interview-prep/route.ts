import { listPublicCatalog } from '@/lib/server/journey-catalog';
import { mapJourneyError } from '@/lib/server/journey';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const body = await listPublicCatalog('interview', {
      q: params.get('q') || undefined,
      family: params.get('family') || undefined,
      context: params.get('context') || undefined,
      entry: params.get('entry') || undefined,
      career: params.get('career') || undefined,
      competency: params.get('competency') || undefined,
      type: params.get('type') || undefined,
      page: params.get('page') || undefined,
    });
    return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) { return mapJourneyError(error); }
}
