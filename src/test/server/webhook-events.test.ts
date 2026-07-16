import { describe, expect, it } from 'vitest';
import { beginWebhookEvent, finishWebhookEvent } from '@/lib/server/webhook-events';

class Statement {
  constructor(private db: FakeDb, private sql: string) {}
  private values: unknown[] = [];
  bind(...values: unknown[]) { this.values = values; return this; }
  async first() {
    if (this.sql.startsWith('SELECT status')) {
      const row = this.db.events.get(String(this.values[0]));
      return row ? { status: row.status } : null;
    }
    return null;
  }
  async run() {
    if (this.sql.startsWith('INSERT OR IGNORE')) {
      const [id, type, now] = this.values.map(String);
      if (this.db.events.has(id)) return { meta: { changes: 0 } };
      this.db.events.set(id, { type, status: 'processing', updatedAt: now });
      return { meta: { changes: 1 } };
    }
    if (this.sql.includes("status = 'processing'") && this.sql.includes("status = 'failed'")) {
      const [now, id] = this.values.map(String);
      const row = this.db.events.get(id);
      if (!row || row.status !== 'failed') return { meta: { changes: 0 } };
      row.status = 'processing'; row.updatedAt = now;
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith('UPDATE stripe_webhook_events SET status = ?')) {
      const [status, orderId, error, now, id] = this.values.map((value) => value == null ? null : String(value));
      const row = this.db.events.get(String(id));
      if (row) Object.assign(row, { status: String(status), orderId, error, updatedAt: String(now) });
      return { meta: { changes: row ? 1 : 0 } };
    }
    throw new Error(`Unhandled SQL: ${this.sql}`);
  }
}

class FakeDb {
  events = new Map<string, Record<string, string | null>>();
  prepare(sql: string) { return new Statement(this, sql); }
}

describe('Stripe webhook idempotency', () => {
  it('claims a new event once and ignores concurrent duplicate delivery', async () => {
    const db = new FakeDb();
    expect(await beginWebhookEvent(db, 'evt_1', 'checkout.session.completed')).toBe(true);
    expect(await beginWebhookEvent(db, 'evt_1', 'checkout.session.completed')).toBe(false);
  });

  it('allows a failed event to be retried but not a processed event', async () => {
    const db = new FakeDb();
    await beginWebhookEvent(db, 'evt_retry', 'checkout.session.completed');
    await finishWebhookEvent(db, 'evt_retry', 'failed', null, 'temporary');
    expect(await beginWebhookEvent(db, 'evt_retry', 'checkout.session.completed')).toBe(true);
    await finishWebhookEvent(db, 'evt_retry', 'processed', 'ord_1');
    expect(await beginWebhookEvent(db, 'evt_retry', 'checkout.session.completed')).toBe(false);
  });
});
