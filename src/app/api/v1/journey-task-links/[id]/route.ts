import { deleteJourneyTaskLink } from '@/lib/server/journey-negotiation';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteJourneyTaskLink(request,(await params).id));}
