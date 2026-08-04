import { getSession } from '@/lib/server/session';
import { loadJobFeed, normalizeJobFeedPage } from '@/lib/server/job-feed';
import { getJobFeedPreferences } from '@/lib/server/job-feed-workspace';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function GET(request: Request) {
  const session = await getSession(request); if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const url = new URL(request.url); const assessmentId = url.searchParams.get('assessmentId'); if (!assessmentId) return errorResponse('Assessment ID is required.', 400, 'assessment_id_required');
  const page = normalizeJobFeedPage(Number(url.searchParams.get('page') || '1')); const result = await loadJobFeed(session.userId, assessmentId, page);
  if (result.access === 'locked') return errorResponse('An active report or resume entitlement is required.', 403, 'entitlement_required');
  const providerJobCount = result.jobs.length;
  const preferences = await getJobFeedPreferences(session.userId, result.jobs.map((job) => job.id));
  result.jobs = result.jobs.filter((job) => preferences.get(job.id)?.preference !== 'dismissed').map((job) => ({ ...job, ...preferences.get(job.id) }));
  return jsonResponse({ ...result, hasNextPage: providerJobCount === 10 });
}
