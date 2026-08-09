import { describe, expect, it, vi } from 'vitest';
import { processRefundOutboxBatch } from '../../../worker-jobs';

describe('scheduled refund outbox consumer', () => {
  it('claims pending work and finalizes the Stripe refund and order atomically', async () => {
    const statements: Array<{ sql: string; values: unknown[] }> = [];
    const rows = [{ refund_id: 'rfnd_1', order_id: 'order_1', payment_intent_id: 'pi_1', amount: 999 }];
    const DB = {
      prepare(sql: string) {
        return {
          sql,
          values: [] as unknown[],
          bind(...values: unknown[]) { this.values = values; return this; },
          async all() { return { results: rows }; },
          async run() { statements.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; },
        };
      },
      async batch(batch: unknown[]) { return batch; },
    };
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 're_1', status: 'succeeded' }), { status: 200 }));
    const result = await processRefundOutboxBatch({ DB, STRIPE_MODE: 'test', STRIPE_TEST_SECRET_KEY: ['sk', 'test', 'worker'].join('_') }, { fetcher, now: new Date('2026-07-24T00:00:00Z') });
    expect(result).toEqual({ selected: 1, processing: 0, refunded: 1, failed: 0, manualAction: 0 });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(statements.some((entry) => entry.sql.includes("status='processing'"))).toBe(true);
  });
});
