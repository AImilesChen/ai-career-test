import { deletePractice, getPractice, savePractice } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>getPractice(request,(await params).id));}
export async function PATCH(request:Request,{params}:Context){return journeyRoute(async()=>savePractice(request,(await params).id));}
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deletePractice(request,(await params).id));}
