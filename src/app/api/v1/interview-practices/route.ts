import { createInterviewPractice, listInterviewPractices, listJourneyTargets, listPracticeSetup } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return journeyRoute(() => {
  const include = new URL(request.url).searchParams.get('include');
  return include === 'setup' ? listPracticeSetup(request) : include === 'targets' ? listJourneyTargets(request) : listInterviewPractices(request);
}); }
export async function POST(request: Request) { return journeyRoute(() => createInterviewPractice(request)); }
