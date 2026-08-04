import { saveJobFeedAction } from '@/lib/server/job-feed-workspace';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function POST(request: Request) { try { return jsonResponse(await saveJobFeedAction(request)); } catch (error) { const item = error as Error & { status?: number; code?: string }; return errorResponse(item.message || 'Job action failed.', item.status || 500, item.code || 'job_action_failed'); } }
