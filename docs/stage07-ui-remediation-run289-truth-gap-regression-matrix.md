# Stage 07 FINAL_V5 truth, gap and regression matrix — Run 289

Status: LOCAL IMPLEMENTATION VERIFIED — 30 adopted rows implemented against FINAL_V4+V5 authority; local Chrome evidence passed at 1440 and 390×844. Production evidence remains pending deployment.

## 1. Authority and closure

Authority order is frozen as PRD v2.2 → Pricing v5.3 FINAL → Copy Freeze v1.1 → FINAL_V5 incremental package → current source. The sole design manifest is `package/final_adopted_manifest.json`; all entries in `package/deprecated_manifest.json` are excluded.

| Input | Verified SHA-256 / result |
|---|---|
| PRD v2.2 | `7a5b10800f4d887d5dab333241a029d8f5f24a225eec9e7b5b2f715da2a95c4d` |
| Pricing v5.3 FINAL | `1a1861866fdf9d852fde866d60edb927f08ff0e4321dd307057abcf260c881f6` |
| Copy Freeze v1.1 | `ff412d85b9de15304001be3a4f77051b0ba5fa7579704acd1c637da4952e0fb4` |
| FINAL_V5 incremental ZIP | `d712e5831f68515cecec148ac89caccc13554d1e0ca6a2fddf1775985b787233`; `unzip -t` passed |
| Manifest closure | 30 adopted / 30 unique IDs / 8 deprecated / 0 overlap / 0 missing HTML / 0 hash mismatch |
| Git baseline | `main` at `49447c65e17c5e968db5fb163ed74211c866db2b`, equal to `origin/main`, clean before this matrix |

Frozen business overrides always win over visual placeholders: `$0.00 / $9.99 / $19.99`, `$10.00` eligible add-on, one-time/no subscription/no automatic renewal, Pack total `1 role/JD slot / 3 tailoring / 3 re-scan / 5 export`, Google OAuth direct, Stripe Test only, OpenRouter→OpenAI unchanged, no model egress for Resume/JD/personal history.

## 2. Thirty-source mapping and current gap

| # | Adopted key / screen ID | Route, state, viewport | Current source surface | Gap before Run 289 | Required status/evidence |
|---:|---|---|---|---|---|
| 1 | `home-desktop` `10903352059635575854` | `/`, 1440 desktop | `src/app/page.tsx`; `HomepageSections.tsx`; `SignalNavigator.tsx` | H1 hierarchy, hero illustration, section order, CTA rhythm and 1180–1200px desktop container differ; non-adopted radar/extra sections dominate | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/home__desktop-1440.png` |
| 2 | `home-mobile` `261532257546835110` | `/`, 390×844 | same + shared chrome | Mobile is largely desktop compression; adopted independent hero, sample, pricing, FAQ and CTA rhythm missing | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/home__mobile-390.png` |
| 3 | `test-desktop` `3962972547163878224` | `/test`, question in progress, desktop | `TestFlow.tsx`; `src/app/test/page.tsx` | Marketing shell is wrong; adopted assessment close header, 256px phase rail, answer cards and Continue action missing | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/test__desktop-1440.png` |
| 4 | `test-mobile-cookie` `9961455096545084033` | `/test`, mobile + first-visit consent | `TestFlow.tsx`; `ConsentBanner.tsx` | Assessment-specific mobile app bar/rhythm needs parity; consent behavior is already accessible but visual stacking needs alignment | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/test__mobile-390.png` |
| 5 | `pricing-desktop` `2879148458845751589` | `/pricing`, public desktop | `PricingCards.tsx`; pricing page | Forced selected paid card/shared CTA conflicts with adopted independent plan actions; sample-report and final CTA sections missing | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/pricing__desktop-1440.png` |
| 6 | `pricing-mobile` `7162698955077664672` | `/pricing` and result-context plan selection, 390 | `PricingCards.tsx`; `ResultView.tsx`; `CheckoutPreview.tsx` | Generic stack cannot show current selection, ownership/sign-in and inline Stripe Test recovery states | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/pricing__mobile-390.png` |
| 7 | `workspace-desktop` `1654767368661505946` | `/workspace` / results-report workspace, desktop | workspace page; `ResumeWorkspace.tsx`; result/report components | Generic gated card is not adopted Reports/Resume/Coach/Jobs workspace; loading/empty/failed/quota/revoked states missing | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/workspace__desktop-1440.png` |
| 8 | `workspace-mobile` `1991980295190636467` | `/workspace` / report workspace, mobile | same | Adopted close header, compact stats, app navigation and stacked content absent | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/workspace__mobile-390.png` |
| 9 | `state-desktop` `7409330221661372446` | OAuth/checkout/report loading, incomplete, processing, retry, expired/error | `AuthControls.tsx`; `CheckoutPreview.tsx`; `ResultView.tsx`; `PaidReportPanel.tsx` | State visuals/copy/actions inconsistent; no shared adopted status-card system | intentional-contract-override — local Chrome desktop-1440; overflow 0; `evidence/run289/result-state__desktop-1440.png` |
| 10 | `privacy-desktop` `179598345986547941` | `/privacy`, desktop | `src/app/[slug]/page.tsx` | Oversized generic hero/sticky TOC differs from adopted legal masthead/article shell | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/privacy__desktop-1440.png` |
| 11 | `privacy-mobile` `6581797508926191582` | `/privacy`, 390 | same | Adopted mobile legal hierarchy and spacing not matched | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/privacy__mobile-390.png` |
| 12 | `terms-desktop` `9286856109002423058` | `/terms`, desktop | same | Generic legal shell, adopted hierarchy absent | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/terms__desktop-1440.png` |
| 13 | `terms-mobile` `582514144677719857` | `/terms`, 390 | same | Responsive legal hierarchy differs | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/terms__mobile-390.png` |
| 14 | `cookie-policy-desktop` `14288551116709387296` | `/cookie-policy`, desktop | same | Generic legal shell differs | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/cookie-policy__desktop-1440.png` |
| 15 | `cookie-policy-mobile` `4995887425851736440` | `/cookie-policy`, 390 | same | Responsive legal hierarchy differs | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/cookie-policy__mobile-390.png` |
| 16 | `refund-desktop` `11176443077355409730` | `/refund-policy`, desktop | same | Generic legal shell differs | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/refund-policy__desktop-1440.png` |
| 17 | `refund-mobile` `3377725813319084191` | `/refund-policy`, 390 | same | Responsive legal hierarchy differs | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/refund-policy__mobile-390.png` |
| 18 | `disclaimer-desktop` `2630473185084651287` | `/disclaimer`, desktop | same | Generic legal shell differs | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/disclaimer__desktop-1440.png` |
| 19 | `disclaimer-mobile` `9224001015811562816` | `/disclaimer`, 390 | same | Responsive legal hierarchy differs | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/disclaimer__mobile-390.png` |
| 20 | `ai-policy-desktop` `9688153913206779800` | `/ai-policy`, desktop | same | Generic legal shell differs | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/ai-policy__desktop-1440.png` |
| 21 | `ai-policy-mobile` `16513992295622105768` | `/ai-policy`, 390 | same | Responsive legal hierarchy differs | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/ai-policy__mobile-390.png` |
| 22 | `ats-checker-desktop` `6056349929288037895` | `/ats-resume-checker`, upload/validation/quota/privacy | `ResumeUpload.tsx`; ATS route | Missing adopted app shell, usage ledger/evidence rail and exact desktop upload composition | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/ats-checker__desktop-1440.png` |
| 23 | `ats-checker-mobile` `15447839133334120088` | same, 390 | same | Dedicated mobile app bar, compact upload/JD/disclosure stack and safe-area action missing | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/ats-checker__mobile-390.png` |
| 24 | `scan-evidence-desktop` `4374297228350108623` | `/ats-resume-checker/scan/[scan_id]`, ready/failed/delete | `ResumeScanView.tsx`; scan route | Missing full adopted diagnostics/evidence split, legend, usage rail and action hierarchy | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/scan-evidence__desktop-1440.png` |
| 25 | `scan-evidence-mobile` `14229519366146282603` | same, 390 | same | Dedicated app bar, accordion/card rhythm, safe-area actions and delete-dialog fit differ | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/scan-evidence__mobile-390.png` |
| 26 | `tailoring-desktop` `17863603862001145082` | `/.../tailor`, provenance/decision/quota/revoked | `TailoringReview.tsx`; tailor route | Largest gap: adopted 3/6/3 source–editing–history workspace not represented | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/tailoring__desktop-1440.png` |
| 27 | `tailoring-mobile` `10541560472562166880` | same, 390 | same | Missing dedicated app bar, decision stack, sticky CTA/history and adopted 44px Source Reference target | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/tailoring__mobile-390.png` |
| 28 | `version-export-desktop` `6056349929288039560` | `/.../versions/[version_id]`, compare/rescan/export states | `VersionExportView.tsx`; version route | Version history, compare selection, template/export composition and complete state family incomplete | fixed — local Chrome desktop-1440; overflow 0; `evidence/run289/version-export__desktop-1440.png` |
| 29 | `version-export-mobile` `2441766635162664677` | same, 390 | same | Dedicated app bar, tabs/history/template controls, sticky export action and wrapping differ | fixed — local Chrome mobile-390; overflow 0; `evidence/run289/version-export__mobile-390.png` |
| 30 | `access-states-mobile` `2833670840189965361` | shared OAuth/Stripe/Coach/Job Feed/access states, 390 | shared state components; workspace | Reusable adopted mobile status cards and bottom app navigation absent; Coach/Jobs APIs not present | intentional-contract-override — local Chrome mobile-390; overflow 0; `evidence/run289/workspace__mobile-390.png` |

## 3. Shared P0/P1 gaps

| ID | Priority | Gap | Protected behavior |
|---|---|---|---|
| S-01 | P0 | One global marketing Header/Footer wraps assessment and app/workspace routes | Route-aware public, assessment and app shells; preserve skip link, auth verification and keyboard access |
| S-02 | P0 | Workspace/Coach/Job Feed visual success surfaces exceed known real API coverage | Render only verified backend states; unavailable/locked otherwise |
| S-03 | P0 | Results/report/workspace lacks adopted complete state composition | Ownership, entitlement, locked/pending/failed/revoked/ready remain server-authoritative |
| S-04 | P1 | Mobile drawer lacks robust initial focus, trap, inert background and scroll lock | Add semantics without altering real navigation |
| S-05 | P1 | Legacy + FINAL override layers in `globals.css` create specificity and breakpoint drift | Consolidate around explicit route/component classes; preserve focus/reduced-motion |
| S-06 | P1 | Global `overflow-x:hidden` can hide defects | Browser QA must prove `scrollWidth <= innerWidth`; do not use clipping as evidence |
| S-07 | P1 | Inter/Space Grotesk names are not explicitly loaded | Use self-hosted/`next/font` adopted fonts and verify computed family |
| S-08 | P1 | Consent visuals differ, while behavior is already strong | Keep Accept/Reject/Manage/preferences, focus trap, Escape and focus restore tests |

## 4. Five implementation batches

1. Public entry: route-aware shell, shared tokens/font, Home, legal shell, consent/mobile drawer.
2. Assessment and commercial choice: Test, Pricing, OAuth/Stripe shared states.
3. Results/report workspace: real result/report composition, workspace shell, honest Coach/Job Feed availability.
4. Resume path: ATS Entry → Scan Evidence → Tailoring → Version & Export, desktop and mobile from the nine V5 screens.
5. Full state/a11y/visual closeout: all route × auth × entitlement × data-state × viewport rows, then engineering and deployment gates.

Each batch exits only after lint/typecheck/relevant tests and browser task-flow evidence. Local closeout: lint/typecheck, 148/148 tests, Next build, OpenNext bundle, 16/16 route contract, Wrangler dry-run, audit 0 vulnerabilities, 34 route×viewport captures, 0 horizontal overflow. `state-desktop` and `access-states-mobile` intentionally render fail-closed unavailable/locked states because local production bindings are absent; no mock success was introduced.
