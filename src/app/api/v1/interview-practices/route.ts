import { createInterviewPractice, listInterviewPractices, listJourneyTargets } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return journeyRoute(() => new URL(request.url).searchParams.get('include') === 'targets' ? listJourneyTargets(request) : listInterviewPractices(request)); }
export async function POST(request: Request) { return journeyRoute(() => createInterviewPractice(request)); }
