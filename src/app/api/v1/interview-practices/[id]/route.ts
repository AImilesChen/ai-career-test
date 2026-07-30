import { deleteInterviewPractice, getInterviewPractice, patchInterviewPractice } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
type Context = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: Context) { const { id } = await context.params; return journeyRoute(() => getInterviewPractice(request, id)); }
export async function PATCH(request: Request, context: Context) { const { id } = await context.params; return journeyRoute(() => patchInterviewPractice(request, id)); }
export async function DELETE(request: Request, context: Context) { const { id } = await context.params; return journeyRoute(() => deleteInterviewPractice(request, id)); }
