# Stage 07 UI remediation preflight evidence — Run 281

Status: PRE-IMPLEMENTATION BASELINE
Captured (UTC): 2026-07-23T10:03:06Z
Frozen scope: `AI_CAREER_TEST_STAGE07_UI_REMEDIATION_SCOPE_FREEZE_v1.md`

## 1. Authoritative inputs

| Authority | File | SHA-256 | Verification |
|---|---|---|---|
| PRD | `/root/.hermes/profiles/dazongguan/projects/ai-career-test-auth-fix/docs/product/AI_CAREER_TEST_PRD_v2.2.md` | `7a5b10800f4d887d5dab333241a029d8f5f24a225eec9e7b5b2f715da2a95c4d` | Read and mapped to protected product/API behavior |
| Pricing | `/root/.hermes/profiles/hegui/workspace/AI_CAREER_TEST_PRICING_v5_3_FINAL.md` | `1a1861866fdf9d852fde866d60edb927f08ff0e4321dd307057abcf260c881f6` | Read; `$0/$9.99/$19.99`, one-time purchase, no renewal |
| Compliance | `/root/.hermes/profiles/dazongguan/cache/documents/AI_CAREER_TEST_COMPLIANCE_v3_FINAL.md` | `c0bfda231ec91fd6c433a9cf7a1559f0cbd14753bd9a77f4dec8f2032dd8861e` | Read; no fabricated claims or unsafe production processing |
| Frozen copy | `/root/.hermes/profiles/neirong/cache/documents/AI_CAREER_TEST_STAGE05_COPY_v1_0.md` | `79523778c173766706f5c03b1acf19d45bb8fc35899638175b5168e3351caf51` | Read; subordinate to PRD/Pricing/Compliance when conflicting |
| Final design manifest | `/root/.hermes/profiles/sheji/cache/documents/AI_CAREER_TEST_STAGE06_FINAL_V5_INCREMENTAL/final_design_manifest.json` | `b7ed59107082d6bf90d5e8bde67ff191e3703b735bca2e6733561e4d4fc07b1e` | Read; exact 30-source adopted set |
| Scope freeze | `/root/.hermes/profiles/dazongguan/cache/documents/AI_CAREER_TEST_STAGE07_UI_REMEDIATION_SCOPE_FREEZE_v1.md` | `2a27de3201f1df1f32ca66551cd0d2c45a3ae8bfe4bad7bb9b05e2ac7dde8447` | Read; no out-of-scope business/API rewrite |

No source document is copied into the repository. No credential value was captured.

## 2. FINAL_V5 manifest closure

Verification was run against `package/final_adopted_manifest.json`, `package/deprecated_manifest.json`, and all adopted HTML files.

- Declared `manifest_count`: 30
- Adopted entries: 30
- Unique adopted screen IDs: 30
- Deprecated entries: 8
- Adopted/deprecated ID overlap: none
- Missing adopted HTML files: none
- Adopted HTML hash mismatches: none
- Closure errors: 0

Only the 30 adopted HTML sources are implementation authority. Deprecated sources are excluded.

## 3. Git/repository baseline

| Item | Baseline |
|---|---|
| Repository | `/root/.hermes/profiles/kaifa/projects/ai-career-test` |
| Branch | `main` |
| Local HEAD | `cc66303315541f740279d596402c74ef34e25a1b` |
| `origin/main` | `cc66303315541f740279d596402c74ef34e25a1b` |
| Ahead / behind before docs | `0 / 0` |
| Remote | `git@github.com-hermes-opc-backup:AImilesChen/ai-career-test.git` |
| Working tree before docs | clean |

The rollback tag is created and pushed after this preflight/matrix commit and before any source-code UI patch. The resulting remote tag is recorded in the implementation evidence.

## 4. Online baseline

Requested baseline URL: `https://ai-career-test.pages.dev/`.

- The current execution environment cannot resolve the host (`net::ERR_NAME_NOT_RESOLVED`).
- An independent HTTP probe was blocked before network execution by the environment's outbound-domain approval gate.
- Therefore no HTTP status, HTML digest, screenshot, route health, or deployed Git SHA is claimed for this host in this run.
- Production deployment and same-commit online regression remain blocked unless a resolvable, owner-confirmed target is available.

This DNS limitation does not weaken local implementation gates. It does prevent a production `DONE` claim.

## 5. Protected behavior baseline

The UI remediation must preserve all of the following:

- assessment draft, idempotent submit, backend-generated result states;
- checkout/order/entitlement authorization, webhook verification, and signed report download;
- no browser-created order, entitlement, AI result, report URL, scan state, or login state;
- Resume ownership checks, finite usage, 403/409/410 distinctions, and deletion behavior;
- Resume evidence taxonomy and fail-closed tailoring: an accepted suggestion requires source `resumeSpanIds`;
- no fabricated resume experience, metrics, qualifications, or claims;
- cookie consent dialog semantics, initial focus, Tab loop, Escape close, focus restoration, Reject and Manage Preferences;
- canonical/robots/security/SEO metadata and the existing `/v1/*` public contract;
- no Stripe Live charge or unapproved personal-data production processing.

## 6. Known pre-existing contract conflict

The final UI/copy authority now specifies one role/JD per Resume Direction Pack. Current frontend default/copy and backend policy still encode five role/JD slots. This remediation will correct visible UI/copy to one, but will not silently rewrite backend schema or entitlement policy outside the frozen UI scope. A separate backend/PRD migration is required before a full production claim if the server continues to authorize five.
