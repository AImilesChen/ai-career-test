import { describe, expect, it } from 'vitest';
import { growthRoute } from '@/lib/server/growth-route';
import { growthError } from '@/lib/server/growth';

describe('growth API response boundary', () => {
  it('adds no-store and noindex headers to private responses', async () => {
    const response = await growthRoute(async () => ({ ok: true }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('returns stable safe error codes without internal details', async () => {
    const response = await growthRoute(async () => { throw growthError('Sign in required.', 401, 'AUTH_REQUIRED'); });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { message: 'Sign in required.', code: 'AUTH_REQUIRED' } });
  });

  it('maps unexpected failures to a generic response', async () => {
    const response = await growthRoute(async () => { throw new Error('database host and secret'); });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('database host');
  });
});
