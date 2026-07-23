# Stage 07 coverage matrix — PRD v2.2 / Pricing v5.3 / Compliance v3 / FINAL_V4 + V5D

Status: NEEDS_REVIEW — M4/M5 frontend states and local engineering gates were completed. Canonical Resume routes, an additive D1 migration and private-R2 binding declaration are now present in the working tree, but no Cloudflare migration/bucket binding/parser/export renderer has been externally verified. Production remains blocked and no source document can be treated as processed.

## 1. Preflight evidence

| Input | Version / SHA-256 | Result |
|---|---|---|
| Product contract | PRD v2.2 / `7a5b10800f4d887d5dab333241a029d8f5f24a225eec9e7b5b2f715da2a95c4d` | Read; §§18–25 control ATS scope |
| Pricing | v5.3 / `1a1861866fdf9d852fde866d60edb927f08ff0e4321dd307057abcf260c881f6` | Free `$0.00`; Report `$9.99`; Pack `$19.99`; add-on `$10.00`; finite totals; one-time only |
| Compliance | v3 / `c0bfda231ec91fd6c433a9cf7a1559f0cbd14753bd9a77f4dec8f2032dd8861e` | Read; Stripe Live and production personal-data processing remain NO-GO |
| UI baseline | FINAL_V4 / `b50777532c5d9ee9b48bdf88096ad8d1880a6f656f3b46e3f0fa2b6a7082c86c` | 21 frozen adopted sources |
| UI increment | FINAL_V5D / `d712e5831f68515cecec148ac89caccc13554d1e0ca6a2fddf1775985b787233` | 9 ATS/resume/shared-mobile adopted sources; combined manifest count 30 |
| Frozen copy | 05-copy v1.0 | Read for unchanged existing-site copy; v2.2/Pricing v5.3/Compliance v3 override conflicts |
| Source baseline | `main` / `aba6ec03f7d09672244ca4bc344b047eb8b54042` | Equal to `origin/main`; only this matrix was untracked at resumed-run preflight |
| Remote | `git@github.com-hermes-opc-backup:AImilesChen/ai-career-test.git` | Configured |

Current formal-domain baseline is `https://aicareertest.work`. The legacy `.com` host is not the product contract domain and is not used as deployment evidence.

## 2. Thirty-source implementation matrix

| # | PRD user task / requirement | Route | Adopted source | Pricing / compliance boundary | Component / API contract / state | Test gate |
|---:|---|---|---|---|---|---|
| 1 | Home entry and assessment-led loop | `/` | V4 `home-desktop` | Free start; ATS is not an employer score | existing home + checker IA link | home/route smoke |
| 2 | Responsive home entry | `/` | V4 `home-mobile` | same | existing responsive home | 390×844 overflow/touch |
| 3 | Anonymous 40-question assessment | `/test` | V4 `test-desktop` | `$0`; no login to start | existing `TestFlow` + assessment API | assessment tests |
| 4 | Assessment mobile + consent | `/test` | V4 `test-mobile-cookie` | GA4/Clarity disabled; necessary consent only | existing consent state | consent/mobile tests |
| 5 | Free result and paid choices | `/pricing`, `/results/[id]` | V4 `pricing-desktop` | `$0/$9.99/$19.99`, one-time | existing pricing/results | pricing tests |
| 6 | Responsive plans | `/pricing`, `/results/[id]` | V4 `pricing-mobile` | no subscription/renewal | existing responsive cards | mobile/browser |
| 7 | Workspace shell | `/workspace` | V4 `workspace-desktop` | real entitlement state only | `ResumeWorkspace` fail-closed API client | workspace contract tests |
| 8 | Workspace mobile | `/workspace` | V4 `workspace-mobile` | finite totals, no reset | responsive workspace/navigation | 390×844/touch |
| 9 | OAuth/Stripe shared states | auth/checkout/results | V4 `state-desktop` | Google OAuth direct; Stripe Test | existing auth/checkout verified state | auth/order tests |
| 10 | Privacy page | `/privacy` | V4 `privacy-desktop` | v3 actual data flow, truthful date placeholder | existing legal route | canonical/content |
| 11 | Responsive privacy | `/privacy` | V4 `privacy-mobile` | same | responsive legal page | mobile/footer |
| 12 | Terms page | `/terms` | V4 `terms-desktop` | one-time purchases; payment not live | existing legal route | canonical/alias |
| 13 | Responsive terms | `/terms` | V4 `terms-mobile` | same | responsive legal page | mobile/footer |
| 14 | Cookie policy | `/cookie-policy` | V4 `cookie-policy-desktop` | Plausible cookieless; no GA4/Clarity | existing legal route | canonical/alias |
| 15 | Responsive cookie policy | `/cookie-policy` | V4 `cookie-policy-mobile` | same | responsive legal page | mobile/footer |
| 16 | Refund policy | `/refund-policy` | V4 `refund-desktop` | generation failure full refund; revocation | existing legal route | canonical/alias |
| 17 | Responsive refund policy | `/refund-policy` | V4 `refund-mobile` | same | responsive legal page | mobile/footer |
| 18 | Disclaimer | `/disclaimer` | V4 `disclaimer-desktop` | no official/certified ATS or outcome guarantee | existing legal route | canonical/content |
| 19 | Responsive disclaimer | `/disclaimer` | V4 `disclaimer-mobile` | same | responsive legal page | mobile/footer |
| 20 | AI policy | `/ai-policy` | V4 `ai-policy-desktop` | OpenRouter→OpenAI limited allowlist only | existing legal route | canonical/alias |
| 21 | Responsive AI policy | `/ai-policy` | V4 `ai-policy-mobile` | Resume/JD/raw Coach text zero model egress | responsive legal page | mobile/footer |
| 22 | Upload-first ATS entry | `/ats-resume-checker` | V5D `ats-checker-desktop` | anonymous scan total 1; 10MB PDF/DOCX; 30-day retention | `ResumeUpload` validates type/size client-side; canonical upload-intent/completion backend integration is a release blocker; server remains authority | upload RED/GREEN + no outbound model |
| 23 | ATS entry mobile and retry | `/ats-resume-checker` | V5D `ats-checker-mobile` | same; 44px targets | responsive upload/error state | 390×844/touch |
| 24 | Parse, no-JD/JD, diagnostics, Evidence Map, deletion | `/ats-resume-checker/scan/[scan_id]` | V5D `scan-evidence-desktop` | no official ATS score; private processing; delete controls | `ResumeScanView` → `GET/DELETE /v1/resume/scans/:id`; uploading/quarantined/parsing/failed/ready/delete states | taxonomy/state/403/410 tests |
| 25 | Scan/evidence mobile | same | V5D `scan-evidence-mobile` | supported/missing_wording/missing_evidence/ambiguous distinct | responsive accordions and delete dialog | mobile keyboard/touch |
| 26 | Provenance + accept/reject tailoring | `/ats-resume-checker/scan/[scan_id]/tailor` | V5D `tailoring-desktop` | Pack only; role/JD 1; tailor total 3; never fabricate | `TailoringReview` → POST tailor + PATCH suggestion; 409 conflict; 403 revoked | provenance/decision tests |
| 27 | Tailoring mobile / quota / revocation | same | V5D `tailoring-mobile` | no periodic reset; no evidence means prompt, not claim | responsive decision cards and denial states | mobile/keyboard tests |
| 28 | Version diff, compare, re-scan, templates, export | `/ats-resume-checker/scan/[scan_id]/versions/[version_id]` | V5D `version-export-desktop` | re-scan total 3; export total 5; Modern/Classic/Minimal deterministic | `VersionExportView` → GET version, POST rescan/export; only backend-authorized download handles | diff/export/fail-closed tests |
| 29 | Version/export mobile | same | V5D `version-export-mobile` | local deterministic PDF/DOCX; expired/revoked denied | responsive tabs/template controls/retry | mobile/overflow/touch |
| 30 | Mobile auth, checkout, purchase and feature access states | shared account/workspace | V5D `access-states-mobile` | real Order/ReportJob/Entitlement only; no fake success; Stripe Test | shared `AccessState` used by workspace/ATS errors; OAuth/session recovery | session/order/entitlement tests |

## 3. API and data boundary

The canonical PRD v2.2 `/v1` contract is implemented as nested resources; `/api/v1/...` is a compatibility alias to the same handlers and security semantics:

- `POST /v1/resume/uploads`, then `POST /v1/resume/uploads/{id}/complete` — private object intake, extension/MIME/magic-byte/size validation, checksum verification and safe parse-job result. Every mutable request requires `Idempotency-Key` and replays its original resource.
- `GET /v1/resume/parse-jobs/{id}`; `POST /v1/resume/scans`; `GET /v1/resume/scans/{id}`; `DELETE /v1/resume/scans/{id}?confirm=true`.
- `POST /v1/resume/scans/{id}/tailor`; `PATCH /v1/resume/suggestions/{id}`; `POST /v1/resume/versions/{id}/rescan`; `POST /v1/resume/versions/{id}/exports`; `GET /v1/resume/exports/{id}/download`.

The code does not fabricate a parser, scan, suggestion, version or export: without a separately reviewed safe parser/export renderer and private Cloudflare bindings, upload completion/export creation return explicit failure states. Resume/JD data has no provider route and is prohibited from OpenRouter egress. Deleted resources return 410; cross-owner access returns 403; legal hold/export-in-progress returns 409; revoked/quota terminal states are not accepted as renderable success content.

## 4. Milestone gates

- M0: this 30-row matrix replaces the former FINAL_V4-only blocker matrix.
- M1: ATS entry/upload/scan state shell with local prevalidation and fail-closed `/v1` contract.
- M2: typed diagnostics and four-state Evidence Map.
- M3: provenance-based accept/reject tailoring with 403/409/quota/revocation handling.
- M4: version compare/re-scan/three templates/export/deletion/410 states.
- M5: workspace/shared mobile auth/order/report/entitlement states remain backend verified.
- M6: full tests, lint, typecheck, Next build, OpenNext build, browser desktop/mobile evidence, push/deploy/same-commit production regression and rollback tag.

No Stripe order or real charge may be created during Stage 07 verification.

## 5. Local execution result (Run 271)

### Implemented and verified locally

- M0–M3: preserved the existing upload, scan, Evidence Map, provenance and tailoring implementation without resetting the shared worktree.
- M4: verified version compare/re-scan/three-template export states; authorised downloads now require a live HTTPS handle with a valid future expiry. Failed/expired export responses remain fail closed with no download link. 403 entitlement revocation and 410 deletion render distinct resource states.
- M4 deletion boundary: a 409 legal hold now stays action-scoped, preserves the already-authorised scan view and shows a local alert instead of replacing the resource with a generic load failure.
- M5: anonymous workspace uses direct Google OAuth recovery, expired session verification cannot present a signed-in workspace, and signed-in copy names only backend-verified finite entitlements (no unlimited claim).
- Security/privacy: Resume/JD UI paths have no client model-provider route; PDF/DOCX and 10 MB prevalidation remains in place; ownership, entitlement and quota values are never fabricated client-side.
- Run 271 final verification: ESLint passed; TypeScript `--noEmit` passed; 25 Vitest files / 87 tests passed; Next.js production build passed; OpenNext bundle passed; 16 external routes passed manifest verification. OpenNext emitted only the known `punycode` deprecation and compatibility-date advisories.
- Browser evidence: desktop checker route returned 200 with CSP/HSTS/security headers, no browser-console errors and keyboard Tab first exposed the 48 px-high skip link. True CDP mobile emulation at 390×844 reported `innerWidth=390`, `document.scrollWidth=390`, `body.scrollWidth=390`, and `.resume-hero-grid` width 358; the primary upload CTA and responsive Menu were visible without clipping or overlap. The only sub-44 px DOM targets were the focus-only skip link before focus, the intentionally hidden file input controlled by its large label, and an inline text link.

### Blocking production dependencies

- The canonical PRD v2.2 staged Resume API is not implemented in this repository. Run 271 local probes returned HTTP 404 for POST `/v1/resume/uploads`, `/v1/resume/scans`, `/api/v1/resume/uploads`, and `/api/v1/resume/scans`.
- The current provisional nested `/v1/resume/*` frontend adapter is not contract-equivalent to the canonical `/v1/resume-*` upload/scan/tailor/version/export workflow. Backend schema availability and adapter alignment are required before successful end-to-end evidence can exist.
- Preflight still reports backend persistence, Stripe Test checkout, entitlement, AI generation and signed-report integrations unverified. No Stripe order or real charge was created.
- Formal deploy remains intentionally blocked: publishing the primary upload flow without a compatible same-origin backend would violate the fail-closed smoke-test and production-safety gate. No push, production deploy, same-commit regression or rollback tag is claimed by this run.
