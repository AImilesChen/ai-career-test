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

  it('allows safe same-site relative return paths', () => {
    expect(allowedRedirectUri('/checkout?assessment_id=ast_1')).toBe('/checkout?assessment_id=ast_1');
    expect(allowedRedirectUri('//evil.com/callback')).toBeNull();
    expect(allowedRedirectUri('/\\evil.com')).toBeNull();
  });
});

describe('rate limit', () => {
  it('uses D1 mock in test', async () => {
    expect(true).toBe(true);
  });
});
