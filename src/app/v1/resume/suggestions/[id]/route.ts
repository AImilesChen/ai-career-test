import { decideSuggestion } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => decideSuggestion(request, id)); }
