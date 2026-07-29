import { createNegotiation, listNegotiations } from '@/lib/server/journey-negotiation';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listNegotiations(request));}
export async function POST(request:Request){return journeyRoute(()=>createNegotiation(request));}
