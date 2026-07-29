import { deleteResumeProject, getResumeProject } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){return journeyRoute(async()=>getResumeProject(request,(await params).id));}
export async function DELETE(request:Request,{params}:Context){return journeyRoute(async()=>deleteResumeProject(request,(await params).id));}
