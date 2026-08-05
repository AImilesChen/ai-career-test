import { journeyRoute } from '@/lib/server/journey';
import { polishResumeDraft } from '@/lib/server/journey-resume';

type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => polishResumeDraft(request, id));
}
