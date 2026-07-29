import { deleteCoverLetter, getCoverLetter } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>getCoverLetter(request,(await params).id));}
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteCoverLetter(request,(await params).id));}
