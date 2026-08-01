# AI Career Test — Backend P0 Closure Handoff

## Scope and release state

Internal implementation is closed on branch `fix/aict-p0-backend-closure-v2`. Production is **not deployed by this change**. Final end-to-end status remains externally gated until Cloudflare secrets are configured and Stripe Test/Google/LLM/private-R2 PDF download are exercised on the formal domain.

## Delivered

- Public `/v1/*` contract rewrites to internal Next `/api/v1/*` routes.
- Google OAuth direct, HTTP-only session, D1 assessment persistence.
- Checkout is bound to an owned `assessmentId`; order and report-job lookups enforce session/user ownership.
- Stripe webhook signature verification, durable event claim/status table, duplicate suppression, paid-only fulfillment, and refund entitlement revocation.
- LLM privacy boundary sends only the anonymous versioned scoring result plus a legacy summary; never name, email, session/user IDs, or raw answers.
- Valid PDF generation with `pdf-lib`, private R2 storage, seven-day HMAC download token, exact object-key binding, and binary `application/pdf` streaming.
- Paid fulfillment provides authenticated in-site PDF delivery and Resend email delivery; failed email state is persisted and can be retried.
- Daily Cloudflare Cron Trigger at `03:17 UTC` removes expired report objects and 30-day assessment/session/idempotency data while retaining financial orders; old webhook receipts are removed after 90 days.
- CSP, HSTS, nosniff, referrer, permissions, and frame-deny response headers.
- Secret-safe integration readiness endpoint with top-level `ready` or `external_gate` and variable names only.

## D1 migrations

Files:

1. `migrations/0001_initial.sql`
2. `migrations/0002_p0_delivery_webhook.sql`

Safe local verification:

```bash
npx wrangler d1 migrations apply ai_career_test --local
npx wrangler d1 execute ai_career_test --local --command \
  "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('report_jobs','stripe_webhook_events') ORDER BY name;"
npx wrangler d1 execute ai_career_test --local --command \
  "PRAGMA table_info(report_jobs);"
```

Remote migration is an explicit release action and is not performed in this branch:

```bash
npx wrangler d1 migrations list ai_career_test --remote
npx wrangler d1 migrations apply ai_career_test --remote
```

Immediately read back the two schema queries against `--remote`. Wrangler's migration ledger makes each migration one-time; do not run raw `ALTER TABLE` commands manually.

## Required Cloudflare bindings/secrets

Never print or commit values. Configure only through Cloudflare secrets/variables:

- Bindings: `DB`, `REPORTS_BUCKET`, `RESUME_BUCKET`
- URLs/origins: `BASE_URL`, `FRONTEND_ORIGIN`, `GOOGLE_REDIRECT_URI`
- Auth: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`
- Stripe Test only: `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_WEBHOOK_SECRET`, `STRIPE_TEST_PRICE_REPORT`, `STRIPE_TEST_PRICE_RESUME`
- Report provider: `DEEPSEEK_API_KEY`, optional `DEEPSEEK_BASE_URL` (must resolve to `https://api.deepseek.com`), optional `DEEPSEEK_MODEL` (must equal `deepseek-v4-pro`; thinking is disabled; OpenRouter/OpenAI and arbitrary providers are rejected)
- Required mail delivery: `RESEND_API_KEY`, `RESEND_FROM`

`GET /v1/health/integrations` must return `external_gate` until every required launch category, including email delivery, is present. The endpoint returns names/statuses only, never values.

## Build and deployment contract

OpenNext must run before Wrangler because `worker-entry.mjs` wraps `.open-next/worker.js` to add the scheduled retention handler:

```bash
npm ci
npm run verify:routes
npm test
npm run lint
npm run typecheck
npm run build
npm run cf:build
npx wrangler deploy --dry-run --outdir /tmp/aict-worker-dry-run
npm audit --audit-level=high
```

Do not deploy, apply remote migrations, use Stripe Live, or merge to main without separate approval.

## Final external-gate QA

After secrets and remote migration are explicitly approved/configured:

1. Confirm `/v1/health/integrations` is `ready` without secret values.
2. Desktop 1440px and mobile 390×844: Google login → 40 answers → save → result.
3. Stripe Test checkout only; verify one order, no subscription, no Live charge.
4. Replay the same webhook event and verify it returns duplicate without a second fulfillment.
5. Verify report is a valid PDF, the signed URL streams it in-site, the token expires, altered token/object key is rejected, and Resend delivery is persisted as sent or failed.
6. Issue a Test-mode refund; verify entitlement is `revoked` and report access is denied.
7. Verify security headers on the formal domain and confirm sensitive routes remain `noindex`/absent from sitemap.
