import { createExport, getExportStatus } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => getExportStatus(request, id)); }
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => createExport(request, id)); }
