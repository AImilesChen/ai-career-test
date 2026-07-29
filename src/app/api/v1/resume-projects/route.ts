import { createResumeProject, listResumeProjects } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request:Request){return journeyRoute(()=>listResumeProjects(request));}
export async function POST(request:Request){return journeyRoute(()=>createResumeProject(request));}
