import { listSavedJobs } from '@/lib/server/job-feed-workspace';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function GET(request: Request) { try { return jsonResponse(await listSavedJobs(request)); } catch (error) { const item = error as Error & { status?: number; code?: string }; return errorResponse(item.message || 'Saved Jobs failed.', item.status || 500, item.code || 'saved_jobs_failed'); } }
