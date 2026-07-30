import { journeyRoute } from '@/lib/server/journey';
import { patchCoverLetterSuggestion } from '@/lib/server/journey-cover-letter';
type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => patchCoverLetterSuggestion(request, id)); }
