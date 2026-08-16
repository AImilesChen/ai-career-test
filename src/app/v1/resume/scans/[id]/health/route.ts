import { createResumeHealth, getResumeHealth } from '@/lib/server/resume-health';
import { resumeRoute } from '@/lib/server/resume-route';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return resumeRoute(() => getResumeHealth(request, id));
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return resumeRoute(() => createResumeHealth(request, id));
}
