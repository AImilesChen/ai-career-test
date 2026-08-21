import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('feedback migration', () => {
  it('creates one independent additive table with bounded fields and idempotency', () => {
    const sql = readFileSync(`${process.cwd()}/migrations/0031_feedback_submissions.sql`, 'utf8');
    expect(sql).toContain('CREATE TABLE feedback_submissions');
    expect(sql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);

    const db = new DatabaseSync(':memory:');
    db.exec(sql);
    const insert = db.prepare(`INSERT INTO feedback_submissions
      (id,type,message,email,page_path,browser_category,device_category,idempotency_key,notification_status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`);
    insert.run('fb_1', 'bug', 'Broken button', null, '/test', 'Chrome', 'mobile', 'idem-1234567890123456', 'pending', '2026-08-21T03:20:00.000Z');
    expect(() => insert.run('fb_2', 'praise', 'Nice', null, '/', 'Chrome', 'desktop', 'idem-2234567890123456', 'pending', '2026-08-21T03:20:00.000Z')).toThrow();
    expect(() => insert.run('fb_3', 'other', 'x'.repeat(2001), null, '/', 'Chrome', 'desktop', 'idem-3234567890123456', 'pending', '2026-08-21T03:20:00.000Z')).toThrow();
    expect(() => insert.run('fb_4', 'other', 'Duplicate', null, '/', 'Chrome', 'desktop', 'idem-1234567890123456', 'pending', '2026-08-21T03:20:00.000Z')).toThrow();
    db.close();
  });
});
