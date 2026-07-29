import { createTarget, listTargets } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listTargets(request));}
export async function POST(request:Request){return journeyRoute(()=>createTarget(request));}
