import type { HistoryItem } from '@/lib/continuation';
import { ADDON_WINDOW_MS } from './commerce-remediation';
import { env } from './env';

export const resultHistorySql = (signedIn: boolean, single = false) => `
  SELECT a.id, a.created_at,
    CASE WHEN json_extract(CASE WHEN json_valid(a.result_json) THEN a.result_json END, '$.responseQuality')='limited' THEN 'Career exploration'
         WHEN json_valid(a.matches) THEN json_extract(a.matches, '$[0]') END AS title,
    MAX(CASE WHEN o.status='fulfilled' AND o.entitlement='active'
      THEN CASE WHEN o.plan='report' THEN 1 ELSE 2 END ELSE 0 END) AS tier,
    MAX(CASE WHEN o.status IN ('paid','processing') THEN 1 ELSE 0 END) AS processing,
    MAX(CASE WHEN o.plan='report' AND o.status='fulfilled' AND o.entitlement='active' THEN o.fulfilled_at END) AS report_date,
    CASE WHEN c.status='active' THEN 5-c.used_count-c.reserved_count
         WHEN c.status IS NULL THEN 5 END AS remaining
  FROM assessments a
  LEFT JOIN orders o ON o.assessment_id=a.id AND ${single && !signedIn ? 'o.session_id=a.session_id AND o.user_id IS NULL' : 'o.user_id=a.user_id'}
    AND (o.plan IN ('report','resume') OR (o.plan='report_to_resume_addon' AND EXISTS (
      SELECT 1 FROM orders b WHERE b.id=o.original_order_id AND b.assessment_id=a.id AND b.user_id=a.user_id
      AND b.plan='report' AND b.status='fulfilled' AND b.entitlement='active')))
  LEFT JOIN coach_ledgers c ON c.assessment_id=a.id AND c.user_id=a.user_id
  WHERE ${signedIn ? 'a.user_id=?' : 'a.session_id=? AND a.user_id IS NULL'}
    ${single ? 'AND a.id=?' : "AND a.strongest<>'' AND a.matches<>'[]'"}
  GROUP BY a.id ORDER BY a.created_at DESC,a.id DESC`;

export async function resultHistory(session: { userId?: string | null; id: string }, assessmentId?: string): Promise<HistoryItem[]> {
  const single = assessmentId !== undefined;
  const query = env().DB.prepare(resultHistorySql(Boolean(session.userId), single));
  const rows = await query.bind(session.userId || session.id, ...(single ? [assessmentId] : [])).all();
  return (rows.results || []).map((row: Record<string, unknown>) => {
    const end = Date.parse(String(row.report_date)) + ADDON_WINDOW_MS;
    return {
      id: String(row.id), title: typeof row.title === 'string' ? row.title : 'Career test',
      date: String(row.created_at), processing: Boolean(row.processing),
      access: row.tier === 2 ? 'resume' : row.tier === 1 ? 'report' : 'free',
      upgradeUntil: row.tier === 1 && end >= Date.now() ? new Date(end).toISOString() : undefined,
      coachRemaining: row.tier && typeof row.remaining === 'number' ? row.remaining : undefined,
    };
  });
}
