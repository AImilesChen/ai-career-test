import { journeyRoute } from '@/lib/server/journey';
import { deleteResumeProject, getResumeProject, patchResumeProject } from '@/lib/server/journey-resume';

type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => getResumeProject(request, id));
}
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => patchResumeProject(request, id));
}
export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return journeyRoute(() => deleteResumeProject(request, id));
}
