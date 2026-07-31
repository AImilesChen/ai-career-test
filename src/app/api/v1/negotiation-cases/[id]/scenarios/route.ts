import { journeyRoute } from '@/lib/server/journey';
import { regenerateNegotiationScenarios } from '@/lib/server/journey-batch6';
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => regenerateNegotiationScenarios(request, id)); }
