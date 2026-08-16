import { beforeEach, describe, expect, it, vi } from 'vitest';

const { envMock, storedBinds } = vi.hoisted(() => ({
  envMock: vi.fn(),
  storedBinds: [] as unknown[][],
}));

vi.mock('./env', () => ({ env: envMock }));

import { buildGoogleAuthUrl } from './oauth';

describe('Google OAuth return target', () => {
  beforeEach(() => {
    storedBinds.length = 0;
    envMock.mockReset();
    envMock.mockReturnValue({
      DB: {
        prepare() {
          return {
            bind(...values: unknown[]) { storedBinds.push(values); return this; },
            async run() { return { success: true }; },
          };
        },
      },
      BASE_URL: 'https://aicareertest.work',
      FRONTEND_ORIGIN: 'https://aicareertest.work',
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_REDIRECT_URI: 'https://aicareertest.work/v1/auth/google/callback',
    });
  });

  it('stores the exact same-origin CMS path and query for callback redirect', async () => {
    const returnTo = 'https://aicareertest.work/admin/blog/posts/post-1/edit?tab=review';

    const result = await buildGoogleAuthUrl(returnTo);

    expect(result.state.returnTo).toBe(returnTo);
    expect(storedBinds[0]?.[3]).toBe(returnTo);
  });

  it.each([
    'https://evil.example/admin/blog',
    '//evil.example/admin/blog',
    '/admin/blog',
  ])('fails an unapproved OAuth return target closed: %s', async (returnTo) => {
    const result = await buildGoogleAuthUrl(returnTo);

    expect(result.state.returnTo).toBe('/');
    expect(storedBinds[0]?.[3]).toBe('/');
  });
});
