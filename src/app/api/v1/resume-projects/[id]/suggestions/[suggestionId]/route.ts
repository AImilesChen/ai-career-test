import { decideResumeSuggestion } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string;suggestionId:string}>};
export async function PATCH(request:Request,{params}:Context){return journeyRoute(async()=>{const p=await params;return decideResumeSuggestion(request,p.id,p.suggestionId);});}
