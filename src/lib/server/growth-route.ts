import type { GrowthError } from './growth';

const headers = {
  'Cache-Control': 'private, no-store',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

export async function growthRoute(run: () => Promise<Record<string, unknown>>): Promise<Response> {
  try {
    return new Response(JSON.stringify(await run()), { status: 200, headers });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return new Response(JSON.stringify({ error: { message: 'Request body must be valid JSON.', code: 'INVALID_JSON' } }), { status: 400, headers });
    }
    const known = error as Partial<GrowthError>;
    if (typeof known.status === 'number' && typeof known.code === 'string') {
      return new Response(JSON.stringify({ error: { message: known.message || 'Request failed.', code: known.code } }), { status: known.status, headers });
    }
    if (typeof known.code === 'string') {
      const status = known.code === 'PLAN_READONLY' ? 423
        : known.code.endsWith('_NOT_FOUND') ? 404
        : known.code.includes('CONFLICT') ? 409
        : 422;
      return new Response(JSON.stringify({ error: { message: known.message || 'Request validation failed.', code: known.code } }), { status, headers });
    }
    return new Response(JSON.stringify({ error: { message: 'Career Growth request failed safely.', code: 'GROWTH_INTERNAL_ERROR' } }), { status: 500, headers });
  }
}
