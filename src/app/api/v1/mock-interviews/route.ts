import { journeyRoute } from '@/lib/server/journey';
import { createMockInterview, listMockInterviews } from '@/lib/server/journey-batch6';
export async function GET(request: Request): Promise<Response> { return journeyRoute(() => listMockInterviews(request)); }
export async function POST(request: Request): Promise<Response> { return journeyRoute(() => createMockInterview(request)); }
