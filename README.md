# AI Career Test

Next.js 15 + TypeScript frontend for https://aicareertest.work, bundled for Cloudflare Workers with OpenNext.

## Local development

```bash
cp .env.example .env.local
npm install
npm run dev
```

The frontend deliberately has no simulated authentication, assessment result, payment, or report fallback. Without `NEXT_PUBLIC_API_BASE_URL`, those actions show a safe configuration failure while public content remains usable.

## Quality gates

Run in order:

```bash
npm run preflight # emits code/binding/configuration evidence and intentionally exits 1 until a separate external-E2E launch gate exists
npm run lint
npm run typecheck
npm run test
npm run build
npm run cf:build
npm audit --audit-level=high
```

## Integration and privacy

- Google OAuth starts at the configured API and is completed server-side with state/nonce/PKCE validation.
- Optional analytics is blocked until explicit browser consent.
- Checkout redirects only to an HTTPS provider-hosted URL returned by the API.
- Private keys and OAuth secrets must be configured as backend or Cloudflare Worker secrets, never as `NEXT_PUBLIC_*` values.

See `docs/integration-contract.md` and `.env.example` for the complete contract and expected failure states.
