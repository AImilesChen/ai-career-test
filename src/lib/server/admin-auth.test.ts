import { describe, expect, it } from 'vitest';
import { configuredAdminIds, isAdminUser, maskEmail, safeReference } from './admin-auth';

describe('admin authorization policy', () => {
  it('fails closed when the allowlist is absent or empty', () => {
    expect(isAdminUser('user-1', undefined)).toBe(false);
    expect(isAdminUser('user-1', ' , ')).toBe(false);
  });

  it('requires an exact immutable user id match', () => {
    expect(configuredAdminIds(' user-1, user-2 ')).toEqual(new Set(['user-1', 'user-2']));
    expect(isAdminUser('user-1', 'user-1,user-2')).toBe(true);
    expect(isAdminUser('USER-1', 'user-1,user-2')).toBe(false);
    expect(isAdminUser(null, 'user-1')).toBe(false);
  });

  it('masks personal email and external references', () => {
    expect(maskEmail('person@example.com')).toBe('pe****@example.com');
    expect(maskEmail('invalid')).toBeNull();
    expect(safeReference('cs_123456789012345')).toBe('cs_12345…2345');
  });
});
