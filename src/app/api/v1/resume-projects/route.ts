import { journeyRoute } from '@/lib/server/journey';
import { createResumeProject, listResumeProjects } from '@/lib/server/journey-resume';

export async function GET(request: Request): Promise<Response> {
  return journeyRoute(() => listResumeProjects(request));
}
export async function POST(request: Request): Promise<Response> {
  return journeyRoute(() => createResumeProject(request));
}
