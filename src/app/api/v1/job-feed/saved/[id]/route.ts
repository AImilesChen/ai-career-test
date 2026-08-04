import { updateSavedJobStatus } from '@/lib/server/job-feed-workspace';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) { try { const { id } = await context.params; return jsonResponse(await updateSavedJobStatus(request, id)); } catch (error) { const item = error as Error & { status?: number; code?: string }; return errorResponse(item.message || 'Saved job update failed.', item.status || 500, item.code || 'saved_job_update_failed'); } }
