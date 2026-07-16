import { describe, expect, it } from 'vitest';
import { revokeReportAccess } from '@/lib/server/reports';

describe('refund report revocation', () => {
  it('revokes only the refunded order report and preserves other reports for the assessment', async () => {
    const sql: string[] = [];
    const deleted: string[] = [];
    const db = {
      prepare(statement: string) {
        sql.push(statement);
        return {
          bind() {
            return {
              async first() { return { r2_key: 'reports/ast_1.pdf' }; },
              async run() { return { meta: { changes: 1 } }; },
            };
          },
        };
      },
    };
    const bucket = { async delete(key: string) { deleted.push(key); } };
    await revokeReportAccess('ord_1', db, bucket);
    expect(deleted).toEqual(['reports/ast_1.pdf']);
    expect(sql.some((statement) => statement.includes('WHERE order_id = ?'))).toBe(true);
  });
});
