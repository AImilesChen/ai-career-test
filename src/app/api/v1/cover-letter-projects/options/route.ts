import { coverLetterOptions } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>coverLetterOptions(request));}
