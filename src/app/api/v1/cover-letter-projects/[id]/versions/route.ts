import { createCoverVersion } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function POST(request:Request,{params}:Context){return journeyRoute(async()=>createCoverVersion(request,(await params).id));}
