import { createMock, listMocks } from '@/lib/server/journey-writing';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listMocks(request));}
export async function POST(request:Request){return journeyRoute(()=>createMock(request));}
