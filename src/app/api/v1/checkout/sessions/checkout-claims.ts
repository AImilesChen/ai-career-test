const ADDON_REPLAY_SECONDS = 24 * 60 * 60;
const STALE_CLAIM_SECONDS = 60;

export const DELETE_STALE_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NULL AND status = 102";
export const DELETE_COMPLETED_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NOT NULL";
export const STORE_CHECKOUT_RESPONSE_SQL = 'UPDATE idempotency_keys SET status = 200, response = ? WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102';
export const TAKE_OVER_STALE_CHECKOUT_CLAIM_SQL = "UPDATE idempotency_keys SET created_at = ?, claim_token = ?, stripe_token = COALESCE(stripe_token, ?), stripe_expires_at = COALESCE(stripe_expires_at, ?), stripe_original_order_id = COALESCE(stripe_original_order_id, ?) WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NULL AND status = 102";
export const RELEASE_CHECKOUT_CLAIM_SQL = "UPDATE idempotency_keys SET created_at = 0, claim_token = '' WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102";

export function checkoutUserId(session: { userId: string | null } | null): string | null {
  return session?.userId || null;
}

export function checkoutStripeOperationKey(key: string, stripeToken: string): string {
  return `${key}:stripe-generation:${stripeToken}`;
}

export function checkoutRequestKey(subject: string, assessmentId: string, plan: string, originalOrderId: string | undefined, clientKey: string): string {
  if (plan === 'report_to_resume_addon') return `checkout:${subject}:${assessmentId}:${plan}:addon-current`;
  return `checkout:${subject}:${assessmentId}:${plan}:${originalOrderId || '-'}:${clientKey}`;
}

export function shouldReplaceAddonClaim(createdAt: number, hasResponse: boolean, nowEpoch: number, stripeStatus: string | null = null): boolean {
  return hasResponse
    ? nowEpoch - createdAt >= ADDON_REPLAY_SECONDS && stripeStatus === 'expired'
    : nowEpoch - createdAt >= STALE_CLAIM_SECONDS;
}
