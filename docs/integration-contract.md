# Frontend integration contract

The browser uses `NEXT_PUBLIC_API_BASE_URL` when explicitly configured and otherwise uses the current same-site origin. It never falls back to simulated authentication, persistence, results, reports, entitlements, or payments. The machine-readable source is `docs/frontend-api-contract.yaml`.

## Google OAuth direct connection

1. Browser navigates to `GET /v1/auth/google/start?return_to=<absolute same-site URL>`.
2. Backend creates and persists state, nonce, PKCE and CSRF protections in secure HTTP-only cookies, then redirects to Google.
3. Google returns to `/v1/auth/google/callback` on the API origin.
4. Backend validates all protections, exchanges the code, creates the server session, and redirects only to an allowlisted frontend URL.
5. `GET /v1/auth/session` returns an anonymous or authenticated session; `DELETE /v1/auth/session` revokes it.
6. The browser handles anonymous, authenticated, 401 expired, 403 forbidden, callback failure, and logout states.

OAuth credentials and refresh tokens belong only in the backend secret store. This frontend neither declares nor reads them.

## Assessment persistence

- `POST /v1/assessment-drafts` creates server-persisted progress.
- `PATCH /v1/assessment-drafts/:id` updates progress after answers change.
- `POST /v1/assessments` requires an `Idempotency-Key` and persists final answers plus scored result.
- `GET /v1/assessments/:id` loads the authoritative result.
- The frontend uses a 12-second timeout, distinguishes offline/timeout/API failures, keeps an idempotency key across retries, and stores no answers or result in browser storage.

## AI report and PDF

- Report generation uses the backend-only `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, and `DEEPSEEK_MODEL` contract. Requests go directly to the official DeepSeek API at `https://api.deepseek.com` using only `deepseek-v4-pro`, with thinking explicitly disabled. Legacy `OPENROUTER_*`, `OPENAI_*`, arbitrary base URLs/models, and provider fallback fail closed.
- Report generation sends only anonymous, versioned scoring output and a legacy aggregate summary. ATS tailoring is a separate explicit user action: the backend sends only selected non-contact resume passages and extracted JD requirement terms to the same official DeepSeek endpoint, validates every returned rewrite against its cited source passage, and consumes quota only after a validated result is persisted. Identity, email/contact-like lines, account/session/order IDs, raw files, exports, and raw assessment answers are excluded from model requests.
- `POST /v1/assessments/:id/report-jobs` starts an entitled backend generation job.
- `GET /v1/report-jobs/:id` exposes queued, generating, ready, or failed state.
- `POST /v1/report-jobs/:id/retry` retries a failed job.
- `GET /v1/assessments/:id/report` returns `{ url, expiresAt }` after session/entitlement authorization. The URL contains an HMAC token expiring within seven days.
- Calling that URL with the valid token streams the actual R2 object as `application/pdf`; it does not return self-referential JSON.
- Paid fulfillment includes authenticated in-site PDF download plus email delivery; resend failures are durable and retryable.
- 401, 403, 404 and 410 states are visible. The frontend never fabricates generation success or a PDF.

## Stripe Test checkout, webhook, entitlement, refund

`POST /v1/checkout/sessions` accepts only the frozen plan identifier and returns a Stripe Test hosted HTTPS URL. `GET /v1/orders/by-checkout-session/:id` resolves the return identifier to backend/webhook-backed order and entitlement state. Query parameters identify a lookup only; they cannot mark an order paid or grant access. Pending, paid, fulfilled, failed, refunded, active, pending, and revoked states are rendered from the response.

No Stripe Live payment or production-domain binding is authorized in Stage 07.

## Consent analytics and webmaster

Before explicit consent, no optional analytics script is rendered and tracking calls are dropped. After consent, Plausible loads; GA4 and Clarity load only when their public IDs exist. The consent choice key is `ai-career-test-consent-v1`. Events implemented in code are `page_view`, `test_start`, `test_complete`, `pricing_view`, `checkout_start`, `report_ready`, and `report_download`.

GSC/Bing metadata renders only when verification values are provided. Robots, sitemap and canonical URLs are code-ready for `https://aicareertest.work`, but platform verification/submission and the formal-domain switch remain external actions.

## Safe preflight

Run `npm run preflight`. Its JSON is split into `CODE`, `BOUND_RUNTIME`, `RUNTIME_CONFIGURATION`, and `LAUNCH`. It prints only allowlisted configuration names and boolean/status evidence—never configuration values. The health route reports configuration presence and shape (`evidence: configuration_presence_only`); it does not exercise D1, R2, OAuth, Stripe, DeepSeek, or Resend end to end. Missing, malformed, unknown, unreachable, and `external_gate` payloads fail closed. Even a complete `configuration_ready` payload exits 1 with `LAUNCH.status: external_e2e_required`; launch approval requires separate deployed E2E evidence for every critical integration. An unset explicit API base uses the same-origin application default while leaving the runtime probe pending.

## Production switch checklist (not authorized in this task)

1. Confirm the formal-domain binding separately.
2. Set frontend API origin and backend CORS/credential allowlist.
3. Register exact Google callback and approved frontend origin.
4. Verify canonical, robots, sitemap, Open Graph and OAuth return URLs online.
5. Verify GA4/Clarity/GSC/Bing with platform evidence.
6. Keep Stripe in Test until a separately approved Live cutover.
