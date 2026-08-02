# Career Coach P2 quiesced cutover

`0016_structured_coach_sessions.sql` is intentionally fail-closed for legacy P1 writes. Do not run it as an ordinary rolling migration.

## Required sequence

1. Build and deploy a temporary bridge from the current P1 production commit. The bridge changes only `POST /api/v1/coach` to return HTTP 503 with: `Career Coach is briefly unavailable for a safe upgrade. No session was used.` GET and all unrelated routes remain available.
2. Wait at least 90 seconds (greater than the 30-second provider timeout) so requests admitted before the bridge can finish.
3. Verify no recently active P1 write remains:

   ```sh
   npx wrangler d1 execute ai_career_test --remote --command "SELECT COUNT(*) AS recent_processing FROM coach_questions WHERE status='processing' AND julianday(updated_at) >= julianday('now','-5 minutes');"
   ```

   Proceed only when `recent_processing = 0`. Older stale rows are intentionally backfilled as `generating` and released by P2 stale recovery without consuming quota.
4. Apply `0016` remotely and verify it is recorded:

   ```sh
   npx wrangler d1 migrations apply ai_career_test --remote
   npx wrangler d1 migrations list ai_career_test --remote
   ```

5. Deploy the already-built and fully gated P2 worker immediately.
6. Verify `/`, `/pricing`, `/coach`, `/workspace`, `/api/v1/health/integrations`, unauthenticated Coach rejection, an entitled structured session, one clarification/follow-up path, quota accounting, and refund/revocation behavior.

## Failure handling

- Before step 4: redeploy the P1 production commit to remove the bridge.
- After step 4: keep the bridge in place and repair/redeploy P2. Do not redeploy the unguarded P1 worker against the migrated schema.
- Create the P2 rollback tag only after production verification. The tag restores application code; D1 `0016` is additive and remains in place.
