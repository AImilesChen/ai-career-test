import { downloadCoverExport } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{handle:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>downloadCoverExport(request,(await params).handle));}
