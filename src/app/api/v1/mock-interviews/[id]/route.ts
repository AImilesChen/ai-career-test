import { journeyRoute } from '@/lib/server/journey';
import { deleteMockInterview, getMockInterview } from '@/lib/server/journey-batch6';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => getMockInterview(request, id)); }
export async function DELETE(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => deleteMockInterview(request, id)); }
