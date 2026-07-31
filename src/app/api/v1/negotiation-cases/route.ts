import { journeyRoute } from '@/lib/server/journey';
import { createNegotiationCase, listNegotiationCases } from '@/lib/server/journey-batch6';
export async function GET(request: Request): Promise<Response> { return journeyRoute(() => listNegotiationCases(request)); }
export async function POST(request: Request): Promise<Response> { return journeyRoute(() => createNegotiationCase(request)); }
