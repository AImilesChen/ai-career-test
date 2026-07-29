import { createResumeSuggestion } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
type Context={params:Promise<{id:string}>};
export async function POST(request:Request,{params}:Context){return journeyRoute(async()=>createResumeSuggestion(request,(await params).id));}
