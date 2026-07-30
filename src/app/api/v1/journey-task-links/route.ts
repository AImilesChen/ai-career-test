import { createJourneyTaskLink, listJourneyTaskLinks, listLinkableGrowthActions } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return journeyRoute(() => new URL(request.url).searchParams.get('include') === 'actions' ? listLinkableGrowthActions(request) : listJourneyTaskLinks(request)); }
export async function POST(request: Request) { return journeyRoute(() => createJourneyTaskLink(request)); }
