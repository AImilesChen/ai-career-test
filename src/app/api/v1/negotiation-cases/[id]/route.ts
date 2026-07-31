import { journeyRoute } from '@/lib/server/journey';
import { deleteNegotiationCase, getNegotiationCase, patchNegotiationCase } from '@/lib/server/journey-batch6';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => getNegotiationCase(request, id)); }
export async function PATCH(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => patchNegotiationCase(request, id)); }
export async function DELETE(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => deleteNegotiationCase(request, id)); }
