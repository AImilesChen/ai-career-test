import { deleteTarget } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteTarget(request,(await params).id));}
