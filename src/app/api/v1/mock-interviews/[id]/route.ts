import { deleteMock, getMock } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>getMock(request,(await params).id));}
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteMock(request,(await params).id));}
