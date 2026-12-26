import { scanSession, phaseThree } from '@/lib/server/career-access';
import { getSession } from '@/lib/server/session';
import { env } from '@/lib/server/env';
import { jsonResponse } from '@/lib/server/http';

const options = { headers: { 'Cache-Control': 'private, no-store' } };
export async function GET(request: Request) {
  const session = await getSession(request);
  if (!session) return jsonResponse({ paid: false, free: true, scans: [] }, options);
  const db = env().DB;
  if (phaseThree()) {
    const current = await scanSession(session);
    const key=current.allowance || (session.userId?'user:'+session.userId:'session:'+session.id);
    const ledger=await db.prepare('SELECT * FROM resume_usage_ledger WHERE subject_key=?').bind(key).first();
    const pro=!!current.period, monthly=key.startsWith('free:');
    const paid=!monthly && ledger?.entitlement_status==='active' && !ledger.access_hold;
    const remaining=Math.max(0,paid||monthly?Number(ledger?.scan_cap??5)-Number(ledger?.ats_scans_used||0):1-Number(ledger?.anonymous_scans_used||0));
    const scans=await db.prepare(`SELECT a.id,a.created_at AS created,a.delete_at AS expires,
     (SELECT v.id FROM versions v WHERE v.analysis_id=a.id AND v.status IN ('version_ready','rescanned','exported')
       AND ?=1 ORDER BY v.updated_at DESC,v.id DESC LIMIT 1) AS version
     FROM analyses a WHERE ${session.userId?'a.owner_user_id=?':'a.owner_session_id=? AND a.owner_user_id IS NULL'}
     AND a.status IN ('scan_ready','no_jd_result','jd_mapped_result') AND a.delete_at>? AND (a.requires_pack=0 OR ?=1)
     ORDER BY a.created_at DESC,a.id DESC`).bind(Number(paid),session.userId||session.id,new Date().toISOString(),Number(paid)).all();
    const today=new Date();
    return jsonResponse({v3:true,member:pro,signedIn:!!session.userId,paid,remaining,free:!paid&&remaining>0,
      resets:current.period?new Date(current.period.end_at*1000).toISOString():monthly?new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+1,1)).toISOString():undefined,
      review:!!ledger?.access_hold,edits:paid?Math.max(0,Number(ledger.tailor_cap)-Number(ledger.tailoring_used)):undefined,scans:scans.results||[]},options);
  }
  const row = await db.prepare(`SELECT anonymous_scans_used, entitlement_status, access_hold,
    scan_cap-ats_scans_used AS remaining, tailor_cap-tailoring_used AS edits
    FROM resume_usage_ledger WHERE subject_key=?`)
    .bind(session.userId ? 'user:' + session.userId : 'session:' + session.id).first();
  const paid = row?.entitlement_status === 'active' && !Number(row.access_hold);
  const scans = session.userId ? (await db.prepare(`SELECT a.id, a.created_at AS created, a.delete_at AS expires,
    (SELECT v.id FROM versions v WHERE v.analysis_id=a.id AND v.status IN ('version_ready','rescanned','exported')
       AND ?=1 ORDER BY v.updated_at DESC, v.id DESC LIMIT 1) AS version
    FROM analyses a WHERE a.owner_user_id=? AND a.status IN ('scan_ready','no_jd_result','jd_mapped_result')
      AND a.delete_at>? AND (a.requires_pack=0 OR ?=1)
    ORDER BY a.created_at DESC, a.id DESC`).bind(Number(paid),session.userId,new Date().toISOString(),Number(paid)).all()).results : [];
  return jsonResponse({
    paid, free: !Number(row?.anonymous_scans_used), review: Boolean(row?.access_hold),
    remaining: paid ? Math.max(0, Number(row.remaining)) : undefined,
    edits: paid ? Math.max(0, Number(row.edits)) : undefined,
    scans: scans || [],
  }, options);
}
