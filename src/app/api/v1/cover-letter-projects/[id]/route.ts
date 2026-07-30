import { journeyRoute } from '@/lib/server/journey';
import { deleteCoverLetterProject, getCoverLetterProject, patchCoverLetterProject } from '@/lib/server/journey-cover-letter';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => getCoverLetterProject(request, id)); }
export async function PATCH(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => patchCoverLetterProject(request, id)); }
export async function DELETE(request: Request, context: Context): Promise<Response> { const { id } = await context.params; return journeyRoute(() => deleteCoverLetterProject(request, id)); }
