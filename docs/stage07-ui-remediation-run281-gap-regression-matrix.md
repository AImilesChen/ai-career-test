# Stage 07 FINAL_V5 UI gap and regression matrix — Run 281

Status: APPROVED IMPLEMENTATION INPUT (local); production evidence pending
Scope: incremental UI parity only. PRD v2.2, Pricing v5.3, Compliance v3 and frozen copy remain authoritative for business claims.

Legend: `P0` blocks the release contract; `P1` is visible parity/UX debt; `P2` is polish. “Protected regression” means the implementation must retain the named real behavior while changing presentation.

## 1. Cross-site gaps

| ID | Priority | FINAL_V5 expectation | Current gap | Implementation surface | Protected regression / acceptance gate |
|---|---|---|---|---|---|
| G-01 | P0 | Identical shared desktop/mobile header and footer across all 30 sources | Header/Footer are functional but not fully aligned to the adopted blue/yellow chrome, route-aware navigation, compact mobile menu and shared policy treatment | `Header.tsx`, `Footer.tsx`, `globals.css` | Preserve real routes, keyboard menu, 44px targets, skip link, no fake account state |
| G-02 | P1 | Shared token system: navy/blue/yellow palette, radii, shadows, typography, spacing, controls | Existing tokens are close but page-specific styling is inconsistent and several components read as generic panels | `globals.css` | No inline unsafe HTML; contrast, focus-visible, reduced motion, responsive overflow tests |
| G-03 | P0 | Pricing and usage copy exactly follows authority | Current visible/legal copy says five role/JD slots; FINAL_V5/frozen scope requires one | `PricingCards.tsx`, `HomepageSections.tsx`, resume components, legal copy | Keep `$0/$9.99/$19.99`, one-time/no renewal, 3 tailoring, 3 re-scan, 5 export; do not change backend policy silently |
| G-04 | P0 | Cookie mobile/desktop banner and preferences are visually adopted without accessibility loss | Functionality exists; visual hierarchy and responsive spacing do not fully match adopted source | `ConsentBanner.tsx`, `globals.css` | Dialog role/name, focus trap, Escape, restore focus, Accept/Reject/Manage all covered by tests |
| G-05 | P1 | Adopted shared status language and visual states | Current notices/errors/loading are inconsistent between assessment, checkout, results and resume | shared CSS + state components | Backend remains sole source of success/ownership/entitlement; 401/403/409/410 remain distinct |
| G-06 | P1 | Legal pages use adopted sidebar/TOC, title block and readable article shell on desktop/mobile | Current legal route is a single prose column | `[slug]/page.tsx`, `globals.css` | Canonicals, policy content, support address and independent-review warning preserved |

## 2. Thirty-source route matrix

| # | Adopted source | Route / state | Gap to close | Main implementation surface | Regression gate |
|---:|---|---|---|---|---|
| 1 | home-desktop | `/` desktop | Hero proportions, trust row, section cards, blue/yellow rhythm and CTA hierarchy need tighter parity | `page.tsx`, `HomepageSections.tsx`, CSS | Home content and real `/test`/pricing/workspace links; no unsupported outcome claim |
| 2 | home-mobile | `/` 390px | Mobile hero/CTA stack, card spacing and compact nav | same + Header/Footer | no horizontal overflow; 44px controls |
| 3 | test-desktop | `/test` | Question shell, progress indicator, answer cards and save/status layout need adopted treatment | `TestFlow.tsx`, CSS | 40 questions, draft API, idempotency, no local answer/result fabrication |
| 4 | test-mobile-cookie | `/test` mobile + consent | Compact progress/actions and consent banner stacking | `TestFlow.tsx`, `ConsentBanner.tsx`, CSS | keyboard/focus consent contract; save/submit behavior |
| 5 | pricing-desktop | `/pricing` | Plan comparison, selected state, included-features scanability and one-time assurance | `PricingCards.tsx`, pricing page, CSS | exact prices/products; selection navigation; no fake entitlement |
| 6 | pricing-mobile | `/pricing` 390px | Full-card selection, sticky/visible CTA hierarchy and wrap behavior | same | radio semantics; 44px targets; no clipping |
| 7 | workspace-desktop | `/workspace` signed/anonymous | Adopted dashboard shell, usage meters and recovery hierarchy | `ResumeWorkspace.tsx`, nested components, CSS | session verified server-side; backend finite usage only |
| 8 | workspace-mobile | `/workspace` 390px | Compact dashboard, stacked stats and navigation | same | no fabricated signed-in or usage state |
| 9 | state-desktop | OAuth/checkout/report states | Unified success/pending/failure/expired cards and progress labels | `CheckoutPreview.tsx`, `ResultView.tsx`, `PaidReportPanel.tsx`, auth screens | URL params never grant access; webhook/order/entitlement authoritative |
| 10 | privacy-desktop | `/privacy` | Adopted legal masthead, TOC/sidebar and content cards | `[slug]/page.tsx`, CSS | compliance text/canonical unchanged except approved usage correction |
| 11 | privacy-mobile | `/privacy` 390px | TOC and article spacing collapse | same | readable, no overflow, footer links |
| 12 | terms-desktop | `/terms` | Same legal shell; usage copy mismatch | same | one role/JD visible copy; prices/one-time/no renewal preserved |
| 13 | terms-mobile | `/terms` 390px | Responsive legal hierarchy | same | same |
| 14 | cookie-policy-desktop | `/cookie-policy` | Legal shell alignment | same | truthful cookieless/necessary technologies content |
| 15 | cookie-policy-mobile | `/cookie-policy` 390px | Responsive legal hierarchy | same | same |
| 16 | refund-desktop | `/refund-policy` | Legal shell alignment | same | generation/refund/revocation rules preserved |
| 17 | refund-mobile | `/refund-policy` 390px | Responsive legal hierarchy | same | same |
| 18 | disclaimer-desktop | `/disclaimer` | Legal shell alignment | same | no job/interview/ATS guarantee preserved |
| 19 | disclaimer-mobile | `/disclaimer` 390px | Responsive legal hierarchy | same | same |
| 20 | ai-policy-desktop | `/ai-policy` | Legal shell alignment | same | prohibited Resume/JD/raw payload claims preserved |
| 21 | ai-policy-mobile | `/ai-policy` 390px | Responsive legal hierarchy | same | same |
| 22 | ats-checker-desktop | `/ats-resume-checker` | Upload hero/drop zone/privacy panel need adopted layout; visible five-slot copy must become one | `ResumeUpload.tsx`, landing route, CSS | PDF/DOCX, 10MB, max 10 PDF pages, 30-day disclosure, real API only |
| 23 | ats-checker-mobile | same 390px | Upload target, JD field and disclosure stack | same | error/retry states and 44px controls |
| 24 | scan-evidence-desktop | `/ats-resume-checker/scan/[id]` | Diagnostics/evidence split, legend, quota and destructive action hierarchy | `ResumeScanView.tsx`, CSS | supported/missing_wording/missing_evidence/ambiguous remain distinct; 403/410/delete |
| 25 | scan-evidence-mobile | same 390px | Accordions/cards and deletion dialog fit | same | no evidence invented; no overflow |
| 26 | tailoring-desktop | `/.../tailor` | Source/suggestion comparison and accept/reject states need adopted parity; role count copy | `TailoringReview.tsx`, CSS | accept disabled without `resumeSpanIds`; 409 and revoked/quota fail closed |
| 27 | tailoring-mobile | same 390px | Decision cards, evidence chips and actions stack | same | keyboard/touch; no fabricated experience |
| 28 | version-export-desktop | `/.../versions/[id]` | Diff, templates, rescan/export usage and download states need adopted tabs/cards | `VersionExportView.tsx`, CSS | backend-authorized export handle only; expired/revoked no link |
| 29 | version-export-mobile | same 390px | Tabs/template controls/actions wrap | same | no overflow; finite 3 re-scan/5 export |
| 30 | access-states-mobile | auth/checkout/workspace shared | Mobile recovery and order/report/entitlement state composition | shared state components + CSS | no client-created order, entitlement, login or report success |

## 3. Implementation batches and mandatory gates

| Batch | Scope | Exit gate |
|---|---|---|
| B0 | Preflight, matrix, rollback tag | Truth-source hashes and 30/8 manifest closure pass; remote rollback tag resolves to pre-code commit |
| B1 | Tokens, Header/Footer, home, legal shell | lint/typecheck/unit; desktop and 390px smoke; keyboard nav |
| B2 | Test, pricing, consent, checkout/result/report states | existing API/state tests; pricing selection; consent focus/keyboard; no fabricated success |
| B3 | Resume upload/workspace/scan/tailoring/version/export | ownership/provenance/quota tests; 403/409/410; missing span cannot be accepted |
| B4 | Full regression and build | lint, typecheck, full unit suite, Next build, OpenNext build, route manifest, browser desktop/mobile/a11y |
| B5 | Remote/deploy evidence | push exact SHA; production deploy only if readiness gate passes; same-commit route regression; post-deploy rollback tag |

## 4. Out-of-scope and blocker register

| Item | Treatment |
|---|---|
| Backend currently authorizes five role/JD slots while FINAL_V5/PRD visible contract requires one | Correct visible UI/copy now; do not change backend schema/policy in this UI task. Record as production blocker and spawn backend follow-up if requested. |
| Resume parser/export provider and private storage not externally verified | Keep all flows fail closed. Never emulate success. Production personal-data flow remains blocked. |
| Stripe Test/Live integration not verified in this run | No charge attempted. Checkout UI can be aligned, but production payment GO is not claimed. |
| `pages.dev` baseline DNS failure | Local gates continue. Production deployment/online verification cannot be claimed until target resolves and exact deployed SHA is known. |
| OAuth/API placeholder comments or backend model wiring found during audit | Do not modify unless directly required by frozen UI presentation; preserve current security boundary. |

## 5. Acceptance definition

The remediation is locally acceptable only when all 30 adopted sources have a mapped implementation and every protected regression gate passes. It is production acceptable only when the same tested commit is deployed to an owner-confirmed host, critical routes and security headers pass online, and a post-deploy rollback tag is pushed. Until then final state is `[BLOCKED]` or `[NEEDS_REVIEW]`, never `[DONE]`.
