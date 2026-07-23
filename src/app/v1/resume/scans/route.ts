import { createScan } from '@/lib/server/resume';
import { resumeRoute } from '@/lib/server/resume-route';
export async function POST(request: Request) { return resumeRoute(() => createScan(request)); }
