# P2-Foundation analytics contract

Status: technical foundation only. No real-user conversion conclusion is valid until external traffic exists at a useful sample size.

## Privacy and traffic boundary

- Optional analytics runs only after `analytics: true` consent in `ai-career-test-consent-v1`.
- Decline means no optional script and no event delivery.
- Events include `contract_version=2` and `traffic_type=external|internal`.
- Internal/QA sessions must set `localStorage['ai-career-test-traffic']='internal'`; all business views must filter `traffic_type=external`.
- Never send account/session/order/assessment IDs, email, name, resume/JD content, test answers, payment data, or free text.
- `page_path` is normalized: query/hash are removed and dynamic result/scan/report IDs become `:id`.
- Client checkout return is diagnostic only. Paid conversion is the backend `orders` + `stripe_webhook_events` truth source.
- Stripe remains Test/Sandbox. Test orders validate the chain and are never commercial revenue.

## Allowed event properties

Only these keys survive the client sanitizer:

`page_path`, `destination`, `placement`, `content_type`, `depth`, `source`, `plan`, `state`, `outcome`, `step`, `contract_version`, `traffic_type`.

String values are capped at 80 characters; normalized public paths are capped at 160 characters. Unknown fields and unsafe values are discarded.

## Four funnel definitions

### 1. Public content discovery

1. `navigation_click` or `free_resource_click`
2. `content_view` (`career`, `interview`, `resume_template`, `ats_guide`, `career_test_guide`)
3. `content_engaged` (`depth=50|90`)
4. `content_cta_click`

Break down by provider device/referrer/page, `content_type`, destination, and event `placement`. Always filter `traffic_type=external`.

Content-to-tool click rate = unique external content sessions with `content_cta_click` to the named tool / unique external content sessions with `content_view` for the same `content_type`. ATS upload start rate = unique external sessions with `ats_scan_start` / unique external sessions with `page_view` for `/ats-resume-checker`. Career Test start rate = unique external sessions with `test_start` / unique external sessions with a landing or CTA entry to `/test`. Do not combine anonymous events into user-level identity joins.

### 2. Free career test

1. `free_resource_click` or `navigation_click` where destination is `/test`
2. `test_start`
3. `test_complete`
4. `pricing_view` or `pricing_cta_click`

No assessment ID is collected. Counts are aggregate, not user-level identity joins.

### 3. ATS

1. `page_view` with `/ats-resume-checker`
2. `ats_scan_start`
3. `ats_scan_complete`

The events describe process stages only. No file name, resume text, job-description text, scan ID, or export identifier is collected. The paid right is named **5 ATS exports**, not generic PDF exports.

### 4. Paid

1. `pricing_view`
2. `pricing_cta_click` with `plan=report|resume`
3. `checkout_start` with `plan=report|resume|report_to_resume_addon`
4. `checkout_return` for UI diagnostics
5. Backend truth: processed Stripe Test webhook + order `status='fulfilled'` + `entitlement='active'`

`report` is the $9.99 Full Career Report. `resume` is the $19.99 Resume Direction Pack and does not include the full report. Refund/revocation is backend truth (`status='refunded'`, `refund_status='refunded'`, `entitlement='revoked'`).

## Provider setup and QA

Plausible is the current configured provider. GA4/Clarity remain disabled unless their public IDs are explicitly configured and the Cookie Policy is updated before activation. CSP permits the already-supported optional providers, but configuration plus consent is still required before any script loads.

For QA:

```js
localStorage.setItem('ai-career-test-traffic', 'internal')
localStorage.setItem('ai-career-test-consent-v1', JSON.stringify({ necessary: true, analytics: true, updatedAt: new Date().toISOString() }))
location.reload()
```

Verify emitted events contain `traffic_type=internal`; production business views must exclude them. Then test decline by setting `analytics:false` and verify no provider script/request/event.

## Reporting cadence

- Daily while validating: event delivery, consent/decline, internal exclusion, malformed or unknown properties.
- Weekly after real external traffic exists: the four funnel stage counts, split by device/referrer and relevant placement/plan.
- Do not claim CTA, price, plan, or conversion performance from QA/Test traffic.

The backend paid-truth queries are in `scripts/p2_foundation_paid_truth.sql`.
