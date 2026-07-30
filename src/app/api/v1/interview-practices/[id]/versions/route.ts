import { createInterviewPracticeVersion } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
type Context = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: Context) { const { id } = await context.params; return journeyRoute(() => createInterviewPracticeVersion(request, id)); }
