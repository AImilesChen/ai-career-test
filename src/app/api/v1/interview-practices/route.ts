import { createPractice, listPractices } from '@/lib/server/journey-workspace';
import { journeyRoute } from '@/lib/server/journey';
export async function GET(request: Request) { return journeyRoute(() => listPractices(request)); }
export async function POST(request: Request) { return journeyRoute(() => createPractice(request)); }
