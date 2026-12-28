import { getSession } from '@/lib/server/session';
import { env } from '@/lib/server/env';
import { membership } from '@/lib/server/career-access';
import {
  getResumeDirectionPackAccess,
  journeyJson,
  journeyResponse,
  mapJourneyError,
  publicJourneyEnabled,
  type JourneyDb,
} from '@/lib/server/journey';
import { assertResumeCsrf } from '@/lib/server/journey-resume';
import { generateSections, type WritingAttempt } from '@/lib/server/builder-generation';
import { reviewPaidDraft } from '@/lib/builder-paid';
import { meaningfulRewrite, readComparison, type Comparison } from '@/lib/builder-improvement';
import { cleanInput, type GenerationInput } from '@/lib/builder-generation';
import { generateResumePolish } from '@/lib/server/resume-polish';
import { basic, plain, readDraft, type Saved } from '@/lib/builder-model';
import { letterFromBuilder } from '@/lib/server/journey-cover-letter';
import { buildBuilderDocx } from '@/lib/resume-docx';

export const dynamic = 'force-dynamic';
const error = (code: string, status = 403) => journeyResponse({ error: { code } }, status);
const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v);
const orders = `SELECT o.id FROM orders o JOIN assessments a ON a.id=o.assessment_id AND a.user_id=o.user_id
 WHERE o.user_id=? AND o.plan='report' AND o.entitlement='active' AND o.status='fulfilled'
 AND o.id NOT LIKE 'included_%' AND o.amount=999 AND lower(o.currency)='usd'
 AND o.refund_status IN ('none','failed')`;

async function rights(db: JourneyDb, user: string) {
  const pro = await membership(user);
  const pack = await getResumeDirectionPackAccess(db, user);
  const { results } = await db
    .prepare(orders + ' ORDER BY o.created_at')
    .bind(user)
    .all<{ id: string }>();
  const reports = results.length > 0,
    legacy = !pro && pack.state === 'active';
  const limit = pro || legacy ? null : reports ? 3 : 1;
  const sources = results.map((r) => 'report:' + r.id);
  const balances = await db
    .prepare(
      `SELECT source,COUNT(*) AS used FROM builder_edits
   WHERE user_id=? AND (complete=1 OR created>unixepoch()-300) AND source LIKE 'report:%' GROUP BY source`,
    )
    .bind(user)
    .all<{ source: string; used: number }>();
  const reportLeft = (k: string) => Math.max(0, 3 - (balances.results.find((b) => b.source === k)?.used || 0));
  let proLeft = 0;
  if (pro) {
    const row = await db
      .prepare(
        `SELECT tailor_cap-tailoring_used-(SELECT COUNT(*) FROM builder_edits
     WHERE source=? AND complete=0 AND created>unixepoch()-300) AS remaining FROM resume_usage_ledger
     WHERE subject_key=? AND entitlement_status='active' AND access_hold=0`,
      )
      .bind(pro.ledger, pro.ledger)
      .first<{ remaining: number }>();
    proLeft = Math.max(0, row?.remaining || 0);
  }
  const source = proLeft && pro ? pro.ledger : sources.find(reportLeft);
  return {
    source,
    pro: !!pro,
    legacy,
    reports,
    premium: !!pro || reports || legacy,
    limit,
    edits: proLeft || sources.reduce((sum, k) => sum + reportLeft(k), 0),
    editPool: proLeft ? 'subscription' : 'report',
  };
}

async function handle(req: Request) {
  const s = await getSession(req);
  if (!s?.userId) return error('AUTH_REQUIRED', 401);
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) return error('FEATURE_DISABLED', 404);
  const db = env().DB as JourneyDb,
    user = s.userId;
  const now = new Date().toISOString();
  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams;
    const target = params.get('target');
    if (target !== null) {
      if (!target || target.length > 200) return error('NOT_FOUND', 404);
      const row = await db
        .prepare(
          'SELECT role_title, jd_text FROM journey_targets WHERE target_id=? AND user_id=? AND delete_at>? LIMIT 1',
        )
        .bind(target, user, now)
        .first<{ role_title: string; jd_text: string | null }>();
      if (!row) return error('NOT_FOUND', 404);
      const posting = (row.jd_text || '').trim();
      return journeyResponse({
        account: user,
        role: row.role_title.slice(0, 100),
        posting: posting.slice(0, 12000),
        truncated: posting.length > 12000,
      });
    }
    const id = params.get('id');
    if (id && new URL(req.url).searchParams.has('history')) {
      const version = new URL(req.url).searchParams.get('history');
      const join = ` FROM builder_history h JOIN builder_drafts d ON h.draft_id=d.id WHERE d.user_id=? AND d.id=? AND d.delete_at>? AND h.delete_at>?`;
      if (!version) {
        const list = await db
          .prepare('SELECT h.version,h.saved_at AS saved' + join + ' ORDER BY h.version DESC')
          .bind(user, id, now, now)
          .all();
        return journeyResponse({ versions: list.results });
      }
      if (!/^\d{1,10}$/.test(version)) return error('INVALID_INPUT', 422);
      const row = await db
        .prepare('SELECT h.body' + join + ' AND h.version=?')
        .bind(user, id, now, now, Number(version))
        .first<{ body: string }>();
      return row ? journeyResponse({ draft: JSON.parse(row.body) }) : error('NOT_FOUND', 404);
    }
    if (id) {
      const row = await db
        .prepare('SELECT body,version FROM builder_drafts WHERE user_id=? AND id=? AND delete_at>?')
        .bind(user, id, now)
        .first<{ body: string; version: number }>();
      return row
        ? journeyResponse({ draft: JSON.parse(row.body), version: row.version })
        : error('NOT_FOUND', 404);
    }
    const { premium, legacy, reports, pro, limit, edits, editPool } = await rights(db, user);
    const list = await db
      .prepare(
        'SELECT id,title,version,delete_at AS expires FROM builder_drafts WHERE user_id=? AND delete_at>? ORDER BY updated_at DESC',
      )
      .bind(user, now)
      .all<Saved>();
    return journeyResponse({
      account: user,
      cloud: true,
      premium,
      legacy,
      reports,
      pro,
      limit,
      edits,
      editPool,
      list: list.results,
    });
  }
  assertResumeCsrf(req, s.csrfToken);
  const data = await journeyJson(req, 110000);
  const { action, id, version } = data;
  // New clients bind the confirmation to the account shown in the editor.
  // Keep older clients compatible. Authority always comes from the session.
  if (data.account !== undefined && data.account !== user) return error('CHECK_ACCESS');
  if (action === 'delete') {
    if (!validId(id) || !Number.isSafeInteger(version)) return error('INVALID_INPUT', 422);
    const result = await db
      .prepare('DELETE FROM builder_drafts WHERE id=? AND user_id=? AND version=?')
      .bind(id, user, version)
      .run();
    return result.meta?.changes ? journeyResponse({ ok: true }) : error('CONFLICT', 409);
  }
  const access = await rights(db, user);
  if (action === 'letter') {
    if (!access.pro && !access.legacy) return error('CHECK_ACCESS');
    if (!publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')) return error('FEATURE_DISABLED', 404);
    if (!validId(id) || data.confirm !== true) return error('INVALID_INPUT', 422);
    return journeyResponse(await letterFromBuilder(user, id, data));
  }
  if (action === 'edit' || action === 'generate') {
    const { source } = access;
    if (!validId(id) || !source || data.pool !== access.editPool || data.confirm !== true)
      return error('CHECK_ACCESS');
    let input: GenerationInput | undefined;
    let baseline: Comparison | undefined;
    let evidence: Parameters<typeof generateResumePolish>[0] = [];
    if (action === 'generate') {
      try {
        input = cleanInput(data.input);
        if (input.whole) baseline = readComparison(data.baseline, input);
      } catch {
        return error('INVALID_INPUT', 422);
      }
    } else {
      const text = data.text;
      const section = data.section ?? 'experience';
      if (section !== 'experience' && section !== 'summary' && section !== 'projects')
        return error('INVALID_INPUT', 422);
      if (
        typeof text !== 'string' ||
        !text.trim() ||
        text.length > 1800 ||
        /@|https?:|(?:\d[\s()+.-]*){7}/i.test(text)
      )
        return error('REMOVE_CONTACT', 422);
      const role = typeof data.role === 'string' ? data.role.trim() : '';
      if (role && (!/^[\p{L}\p{N} .,&()+/#-]{1,100}$/u.test(role) || /https?|(?:\d[\s()+.-]*){7}/i.test(role)))
        return error('REMOVE_CONTACT', 422);
      evidence = [{ id: section, evidenceType: section, factText: text, ...(role ? { targetRole: role } : {}) }];
    }
    // Serialize reservations per account. Replays, double-clicks and failures must not cost a second edit.
    const claim = await db
      .prepare(
        `INSERT OR IGNORE INTO builder_edits(id,user_id,source) SELECT ?,?,?
     WHERE NOT EXISTS(SELECT 1 FROM builder_edits WHERE user_id=? AND complete=0 AND created>unixepoch()-300)
     AND (SELECT count(*) FROM builder_edits WHERE user_id=? AND created>unixepoch()-60)<10
     AND (substr(?,1,4)='pro:' OR (SELECT count(*) FROM builder_edits WHERE source=? AND complete=1)<3)`,
      )
      .bind(id, user, source, user, user, source, source)
      .run();
    if (!claim.meta?.changes) return error('BUSY', 409);
    try {
      let output;
      if (input) {
        const started = Date.now();
        const attempt: WritingAttempt = { received: false };
        let revisions = await generateSections(input, env(), fetch, attempt);
        if (baseline) {
          let reason = attempt.incomplete ? 'facts' as const : reviewPaidDraft(input, revisions, baseline);
          const remaining = 85000 - (Date.now() - started);
          const approvedWork = revisions.filter(item =>
            item.id !== 'summary' && meaningfulRewrite(input!, [item], baseline!));
          // Keep the original evidence for citation checks, but don't ask the writer
          // to rewrite accepted work just because the opening needs another pass.
          const profileOnly = approvedWork.length > 0 && (reason === 'profile' || reason === 'relevance');
          let last = attempt;
          if (reason && (revisions.length || attempt.received) && remaining >= 10000 && !req.signal.aborted) {
            last = { retry: reason, profileOnly, timeout: Math.min(remaining, 55000) };
            const retry = await generateSections(input, env(), fetch, last);
            const fixed = new Set(approvedWork.map(item => item.id));
            revisions = [...approvedWork, ...retry.filter(item => !fixed.has(item.id))];
            reason = last.incomplete || (attempt.incomplete && !retry.length) ? 'facts' : reviewPaidDraft(input, revisions, baseline);
          }
          if (revisions.reduce((n, row) => n + row.lines.join('\n').length, 0) > 22000) reason = 'facts';
          if (req.signal.aborted) return error('WRITER_UNAVAILABLE', 503);
          if (reason) {
            const code = last.unavailable || last.invalidResponse ? 'WRITER_UNAVAILABLE' :
              reason === 'facts' ? 'NO_CHANGE' : reason === 'profile' ? 'PROFILE_INCOMPLETE' :
              reason === 'relevance' ? 'ROLE_EVIDENCE' : 'TOO_SIMILAR';
            const preview = revisions.filter(item =>
              item.id !== 'summary' && meaningfulRewrite(input!, [item], baseline!));
            return journeyResponse({error: {code}, preview}, code === 'WRITER_UNAVAILABLE' ? 503 : 422);
          }
        }
        if (!revisions.length) return error('NO_CHANGE', 422);
        output = { revisions };
      } else {
        const [result] = await generateResumePolish(evidence, env());
        if (
          !result ||
          /[\n\r]/.test(result.suggestionText) ||
          result.suggestionText.trim() === evidence[0].factText.trim()
        )
          return error('NO_CHANGE', 422);
        output = { suggestion: result.suggestionText };
      }
      const charged = await db
        .prepare(
          `UPDATE builder_edits SET complete=1 WHERE id=? AND user_id=? AND complete=0
       AND created>unixepoch()-300 AND (substr(source,1,4)='pro:' OR substr(source,8) IN (${orders}))`,
        )
        .bind(id, user, user)
        .run();
      if (!charged.meta?.changes) return error('CHECK_ACCESS');
      return journeyResponse(output);
    } catch (cause) {
      if (/builder_allowance_unavailable|career_period_closed/.test(String(cause))) return error('CHECK_ACCESS');
      throw cause;
    } finally {
      await db.prepare('DELETE FROM builder_edits WHERE id=? AND user_id=? AND complete=0').bind(id, user).run();
    }
  }
  let draft;
  try {
    draft = readDraft(data.draft);
  } catch {
    return error('INVALID_INPUT', 422);
  }
  if (!plain(draft).trim()) return error('EMPTY', 422);
  if (!basic.includes(draft.theme) && !access.premium) return error('CHECK_ACCESS');
  if (action === 'word') {
    if (!access.premium) return error('CHECK_ACCESS');
    return new Response(new Uint8Array(buildBuilderDocx(draft)), {
      headers: {
        'Content-Disposition': 'attachment; filename="Resume.docx"',
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'X-Robots-Tag': 'noindex',
      },
    });
  }
  if (action !== 'save' || !validId(id) || !Number.isSafeInteger(version)) return error('INVALID_INPUT', 422);
  const expiry = new Date(Date.now() + 30 * 86400000).toISOString();
  const body = JSON.stringify(draft);
  // The count and insert run in one SQLite statement. Version guards protect other tabs.
  const stored =
    version === 0
      ? await db
          .prepare(
            `INSERT OR IGNORE INTO builder_drafts(id,user_id,title,body,updated_at,delete_at)
   SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM builder_drafts WHERE user_id=? AND delete_at>?)<? RETURNING version`,
          )
          .bind(id, user, draft.title, body, now, expiry, user, now, access.limit ?? 2147483647)
          .first()
      : await db
          .prepare(
            `UPDATE builder_drafts SET body=?,title=?,version=version+1,updated_at=?,delete_at=?
   WHERE id=? AND user_id=? AND version=? AND delete_at>? AND
   (SELECT count(*) FROM builder_drafts WHERE user_id=? AND delete_at>?)<=? RETURNING version`,
          )
          .bind(body, draft.title, now, expiry, id, user, version, now, user, now, access.limit ?? 2147483647)
          .first();
  return stored ? journeyResponse({ id, version: stored.version, expires: expiry }) : error('CONFLICT', 409);
}
export async function GET(req: Request) {
  return handle(req).catch(mapJourneyError);
}
export async function POST(req: Request) {
  return handle(req).catch(mapJourneyError);
}
