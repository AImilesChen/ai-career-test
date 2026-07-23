import { completeUpload } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => completeUpload(request, id)); }
