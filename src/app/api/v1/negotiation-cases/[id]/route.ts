import { deleteNegotiation, getNegotiation, updateNegotiation } from '@/lib/server/journey-negotiation';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>getNegotiation(request,(await params).id));}
export async function PATCH(request:Request,{params}:Context){return journeyRoute(async()=>updateNegotiation(request,(await params).id));}
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteNegotiation(request,(await params).id));}
