import { addJobDescription, deleteScan, getScan } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; const response = await resumeRoute(() => getScan(request, id));
  response.headers.set('Cache-Control', 'private, no-store');
  return response; }
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => addJobDescription(request, id)); }
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) { const { id } = await context.params; return resumeRoute(() => deleteScan(request, id)); }
