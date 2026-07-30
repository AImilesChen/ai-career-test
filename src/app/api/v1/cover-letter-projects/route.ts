import { journeyRoute } from '@/lib/server/journey';
import { createCoverLetterProject, listCoverLetterProjects } from '@/lib/server/journey-cover-letter';
export async function GET(request: Request): Promise<Response> { return journeyRoute(() => listCoverLetterProjects(request)); }
export async function POST(request: Request): Promise<Response> { return journeyRoute(() => createCoverLetterProject(request)); }
