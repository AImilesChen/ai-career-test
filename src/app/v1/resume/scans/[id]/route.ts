import { deleteScan, getScan } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => getScan(request, id)); }
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => deleteScan(request, id)); }
