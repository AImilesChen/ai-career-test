import { journeyRoute } from '@/lib/server/journey';
import { patchResumeSuggestion } from '@/lib/server/journey-resume';

type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => patchResumeSuggestion(request, id));
}
