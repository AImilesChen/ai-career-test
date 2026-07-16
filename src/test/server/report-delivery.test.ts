import { describe, expect, it } from 'vitest';
import { emailDeliveryConfigured, updateReportDeliveryStatus } from '@/lib/server/reports';

class Statement {
  values: unknown[] = [];
  constructor(public sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async run() { return { meta: { changes: 1 } }; }
}

describe('report email delivery state', () => {
  it('keeps email delivery optional when provider settings are absent', () => {
    expect(emailDeliveryConfigured({})).toBe(false);
    expect(emailDeliveryConfigured({ RESEND_API_KEY: 'x', RESEND_FROM: 'reports@example.com' })).toBe(true);
  });

  it('persists a retryable failure without marking the report generation failed', async () => {
    const statements: Statement[] = [];
    const db = { prepare(sql: string) { const item = new Statement(sql); statements.push(item); return item; } };
    await updateReportDeliveryStatus('job_1', 'failed', 'resend_not_configured', db);
    expect(statements[0].sql).toContain('delivery_status');
    expect(statements[0].values.slice(0, 3)).toEqual(['failed', 'resend_not_configured', null]);
  });

  it('records successful delivery time', async () => {
    const statements: Statement[] = [];
    const db = { prepare(sql: string) { const item = new Statement(sql); statements.push(item); return item; } };
    await updateReportDeliveryStatus('job_1', 'sent', null, db);
    expect(statements[0].values[0]).toBe('sent');
    expect(statements[0].values[2]).toEqual(expect.any(String));
  });
});
