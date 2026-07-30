import { createInterviewPractice, listInterviewPractices } from '@/lib/server/journey-practice';
import { journeyRoute } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { return journeyRoute(() => listInterviewPractices(request)); }
export async function POST(request: Request) { return journeyRoute(() => createInterviewPractice(request)); }
