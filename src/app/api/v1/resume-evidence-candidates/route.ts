import { legacyEvidenceCandidates } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>legacyEvidenceCandidates(request));}
