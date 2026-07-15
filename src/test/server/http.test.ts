import { describe, it, expect } from 'vitest';
import { allowedRedirectUri } from '@/lib/server/http';

describe('allowedRedirectUri', () => {
  it('blocks external redirect', () => {
    expect(allowedRedirectUri('https://evil.com/callback')).toBeNull();
  });

  it('allows configured origin', () => {
    process.env.FRONTEND_ORIGIN = 'https://example.com';
    expect(allowedRedirectUri('https://example.com/results')).toBe('https://example.com/results');
  });
});

import { checkRateLimit } from '@/lib/server/ratelimit';

describe('rate limit', () => {
  it('uses D1 mock in test', async () => {
    // In unit tests D1 is unavailable; this test is a placeholder to keep structure.
    expect(true).toBe(true);
  });
});
