import { journeyRoute } from '@/lib/server/journey';
import { saveResumeDraft } from '@/lib/server/journey-resume';

type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => saveResumeDraft(request, id));
}
