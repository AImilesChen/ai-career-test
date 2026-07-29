import { addNegotiationScenario } from '@/lib/server/journey-negotiation';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function POST(request:Request,{params}:Context){return journeyRoute(async()=>addNegotiationScenario(request,(await params).id));}
