import { env } from './env';
import type { Session } from './session';

export function phaseThree() {
  const e = env();
  if (e.CAREER_PRO_SANDBOX === '1') return e.STRIPE_MODE === 'test' && e.CAREER_PRO_LIVE !== '1';
  return e.CAREER_PRO_LIVE === '1' && e.STRIPE_MODE === 'live' &&
    !!e.STRIPE_LIVE_PRICE_PRO?.startsWith('price_') && !!e.STRIPE_LIVE_PORTAL_CONFIG?.startsWith('bpc_') &&
    !!e.STRIPE_LIVE_UPGRADE_COUPON && !!e.STRIPE_LIVE_SECRET_KEY?.startsWith('sk_live_') &&
    !!e.STRIPE_LIVE_WEBHOOK_SECRET && /^https:\/\/aicareertest\.work\/?$/.test(e.BASE_URL || '');
}

export function proConfig() {
  const e = env();
  const live = e.STRIPE_MODE === 'live';
  return {
    live,
    price: live ? e.STRIPE_LIVE_PRICE_PRO : e.STRIPE_TEST_PRICE_PRO,
    coupon: live ? e.STRIPE_LIVE_UPGRADE_COUPON : e.STRIPE_TEST_UPGRADE_COUPON,
    portal: live ? e.STRIPE_LIVE_PORTAL_CONFIG : e.STRIPE_TEST_PORTAL_CONFIG,
    sessionPrefix: live ? 'cs_live_' : 'cs_test_',
  };
}

export function billingOrigin() {
  const root = new URL(env().BASE_URL!);
  if (!phaseThree() || (proConfig().live ? root.origin !== 'https://aicareertest.work'
      : !['localhost','127.0.0.1','[::1]'].includes(root.hostname))) throw Error('invalid_billing_origin');
  return root.origin;
}

export interface Period {
  ledger:string; invoice:string; end_at:number; start_at:number; cancel_at_end:number;
  state:string; subscription:string; customer:string; paid:number;
}
export async function membership(user:string | null):Promise<Period|null> {
  if (!user || !phaseThree()) return null;
  return env().DB.prepare('SELECT * FROM career_active WHERE user_id=? ORDER BY start_at DESC LIMIT 1').bind(user).first();
}

export type ScanSession = Session & { allowance?: string; period?: Period|null };
export const monthlyKey = (user:string) => 'free:'+new Date().toISOString().slice(0,7)+':'+user;

export async function scanSession(s:Session):Promise<ScanSession> {
  if (!s.userId || !phaseThree()) return s;
  const legacy = await env().DB.prepare('SELECT entitlement_status,access_hold FROM resume_usage_ledger WHERE subject_key=?').bind('user:'+s.userId).first();
  if (legacy?.access_hold) return s;
  const period = await membership(s.userId);
  if (period) return {...s, allowance:period.ledger,period};
  if (legacy?.entitlement_status==='active') return s;
  return {...s,allowance:monthlyKey(s.userId)};
}

export async function recheckInfo(id:string, pro:boolean) {
  const row = await env().DB.prepare(`SELECT r.previous_score,r.original,
    (SELECT count(*) FROM career_rechecks WHERE original=?) used
    FROM (SELECT 1) LEFT JOIN career_rechecks r ON r.result_id=?`).bind(id,id).first();
  return { previous:row?.previous_score ?? undefined, child:!!row?.original,
    left:row?.original ? 0 : Math.max(0,(pro?2:1)-Number(row?.used||0)) };
}
