import { createCoverLetter, listCoverLetters } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listCoverLetters(request));}
export async function POST(request:Request){return journeyRoute(()=>createCoverLetter(request));}
