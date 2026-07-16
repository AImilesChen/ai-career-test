import type {} from 'next';

declare global {
  // Runtime bindings injected by Cloudflare Workers / OpenNext
  var EdgeRuntime: string | undefined;
}
