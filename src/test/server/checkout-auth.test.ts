import { describe, expect, it } from 'vitest';
import { checkoutIdentityReady, getActiveOrderForAssessment, orderHasActiveEntitlement } from '@/lib/server/orders';
import { claimAnonymousAssessments } from '@/lib/server/assessments';

describe('paid checkout identity boundary', () => {
  it('rejects anonymous and malformed-email sessions', () => {
    expect(checkoutIdentityReady({ userId: null, email: null })).toBe(false);
    expect(checkoutIdentityReady({ userId: 'usr_1', email: 'not-an-email' })).toBe(false);
    expect(checkoutIdentityReady({ userId: 'usr_1', email: 'buyer@example.com' })).toBe(true);
  });

  it('claims only anonymous assessments from the pre-login session', async () => {
    const statements: Array<{ sql: string; values: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        const item = { sql, values: [] as unknown[] };
        statements.push(item);
        return { bind(...values: unknown[]) { item.values = values; return { async run() { return { meta: { changes: 1 } }; } }; } };
      },
    };
    await claimAnonymousAssessments('anon_1', 'session_user_1', 'usr_1', db);
    expect(statements[0].sql).toContain('user_id IS NULL');
    expect(statements[0].values[0]).toBe('session_user_1');
    expect(statements[0].values[1]).toBe('usr_1');
    expect(statements[0].values[3]).toBe('anon_1');
  });

  it('keeps authenticated purchases accessible after the session rotates', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        const call = { sql, values: [] as unknown[] };
        calls.push(call);
        return { bind(...values: unknown[]) { call.values = values; return { async first() { return null; } }; } };
      },
    };
    await getActiveOrderForAssessment('ast_1', { userId: 'usr_1', sessionId: 'new_session' }, 'cs_1', db);
    expect(calls[0].sql).not.toMatch(/\bAND session_id\s*=/);
    expect(calls[0].values).toEqual(['cs_1', 'ast_1', 'usr_1']);
  });

  it('checks report-job access against an active order owned by the user', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        const call = { sql, values: [] as unknown[] };
        calls.push(call);
        return { bind(...values: unknown[]) { call.values = values; return { async first() { return { id: 'ord_1' }; } }; } };
      },
    };
    await expect(orderHasActiveEntitlement('ord_1', 'usr_1', db)).resolves.toBe(true);
    expect(calls[0].sql).toContain("entitlement = 'active'");
    expect(calls[0].values).toEqual(['ord_1', 'usr_1']);
  });
});
