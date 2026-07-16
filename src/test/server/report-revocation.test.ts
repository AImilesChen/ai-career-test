import { describe, expect, it } from 'vitest';
import { revokeReportAccess } from '@/lib/server/reports';

describe('refund report revocation', () => {
  it('deletes the private object and clears the key so existing tokens stop working', async () => {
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
    await revokeReportAccess('ast_1', db, bucket);
    expect(deleted).toEqual(['reports/ast_1.pdf']);
    expect(sql.some((statement) => statement.includes('r2_key = NULL'))).toBe(true);
  });
});
