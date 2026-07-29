import { decideCoverSection } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string;sectionId:string}>};
export async function PATCH(request:Request,{params}:Context){const p=await params;return journeyRoute(()=>decideCoverSection(request,p.id,p.sectionId));}
