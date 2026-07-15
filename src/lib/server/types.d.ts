import type {} from 'next';

declare global {
  // Runtime bindings injected by Cloudflare Workers / OpenNext
  // eslint-disable-next-line no-var
  var EdgeRuntime: string | undefined;
}
