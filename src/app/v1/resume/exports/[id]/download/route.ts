import { downloadExport } from '@/lib/server/resume';
import { resumeBinaryRoute } from '@/lib/server/resume-route';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeBinaryRoute(() => downloadExport(request, id)); }
