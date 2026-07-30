import { journeyRoute } from '@/lib/server/journey';
import { createCoverLetterExport } from '@/lib/server/journey-cover-letter';
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => createCoverLetterExport(request, id)); }
