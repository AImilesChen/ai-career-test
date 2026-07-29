import { getPublicCatalogEntry } from '@/lib/server/journey-catalog';
import { journeyResponse, mapJourneyError } from '@/lib/server/journey';

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const result = await getPublicCatalogEntry('interview', slug);
    if (result.availability.status === 301) return new Response(null, { status: 301, headers: { Location: '/interview-prep/' + result.availability.location } });
    if (result.availability.status === 410) return journeyResponse({ error: { code: 'CONTENT_GONE' } }, 410);
    if (result.availability.status === 503) return journeyResponse({ error: { code: 'CONTENT_UNAVAILABLE' } }, 503, { 'Retry-After': '3600' });
    return Response.json({ entry: result.entry, sources: result.sources, reviews: result.reviews, relations: result.relations }, { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) { return mapJourneyError(error); }
}
