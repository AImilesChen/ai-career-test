import { createJourneyTaskLink, listJourneyTaskLinks } from '@/lib/server/journey-negotiation';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listJourneyTaskLinks(request));}
export async function POST(request:Request){return journeyRoute(()=>createJourneyTaskLink(request));}
