import { describe, expect, it } from 'vitest';
import { resourceOwnedBySession } from '@/lib/server/authz';

const anonymous = { id: 'session_1', userId: null };
const signedIn = { id: 'session_new', userId: 'user_1' };

describe('resource ownership authorization', () => {
  it('allows the creating anonymous session only', () => {
    expect(resourceOwnedBySession({ sessionId: 'session_1', userId: null }, anonymous)).toBe(true);
    expect(resourceOwnedBySession({ sessionId: 'session_other', userId: null }, anonymous)).toBe(false);
  });

  it('allows the same signed-in user across refreshed sessions', () => {
    expect(resourceOwnedBySession({ sessionId: 'session_old', userId: 'user_1' }, signedIn)).toBe(true);
    expect(resourceOwnedBySession({ sessionId: 'session_old', userId: 'user_2' }, signedIn)).toBe(false);
  });

  it('keeps a durable order accessible by user after its source session is removed', () => {
    expect(resourceOwnedBySession({ sessionId: null, userId: 'user_1' }, signedIn)).toBe(true);
    expect(resourceOwnedBySession({ sessionId: null, userId: 'user_2' }, signedIn)).toBe(false);
    expect(resourceOwnedBySession({ sessionId: null, userId: null }, anonymous)).toBe(false);
  });
});
