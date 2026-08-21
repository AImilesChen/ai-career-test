import { describe, expect, it, vi } from 'vitest';
import { createFeedbackSubmission, validateFeedbackInput, type FeedbackDatabase, type FeedbackInput } from './feedback';

function database(options: { changes?: number; existingId?: string } = {}) {
  const operations: Array<{ sql: string; values: unknown[] }> = [];
  const db: FeedbackDatabase = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          operations.push({ sql, values });
          return {
            async run() { return { meta: { changes: options.changes ?? 1 } }; },
            async first<T>() { return (options.existingId ? { id: options.existingId } : null) as T | null; },
          };
        },
      };
    },
  };
  return { db, operations };
}

const validInput: FeedbackInput = {
  type: 'bug',
  message: 'The continue button does not respond.',
  email: 'reader@example.com',
  pagePath: '/test?step=4',
  browserCategory: 'Chrome',
  deviceCategory: 'mobile',
};

describe('feedback input validation', () => {
  it('normalizes the allowed minimal fields', () => {
    expect(validateFeedbackInput({ ...validInput, message: '  Works oddly.  ', email: ' Reader@Example.com ' })).toEqual({
      ok: true,
      value: { ...validInput, message: 'Works oddly.', email: 'Reader@Example.com' },
    });
  });

  it('rejects unsupported types, blank or overlong messages, invalid email and external paths', () => {
    expect(validateFeedbackInput({ ...validInput, type: 'praise' })).toMatchObject({ ok: false, code: 'invalid_type' });
    expect(validateFeedbackInput({ ...validInput, message: '   ' })).toMatchObject({ ok: false, code: 'message_required' });
    expect(validateFeedbackInput({ ...validInput, message: 'x'.repeat(2001) })).toMatchObject({ ok: false, code: 'message_too_long' });
    expect(validateFeedbackInput({ ...validInput, email: 'not-an-email' })).toMatchObject({ ok: false, code: 'invalid_email' });
    expect(validateFeedbackInput({ ...validInput, pagePath: '//outside.example/path' })).toMatchObject({ ok: false, code: 'invalid_page_path' });
  });
});

describe('feedback persistence and notification', () => {
  it('persists before notifying and records a sent notification', async () => {
    const { db, operations } = database();
    const sendNotification = vi.fn(async () => ({ id: 'email_1' }));

    const result = await createFeedbackSubmission(validInput, 'idem-1234567890123456', {
      db,
      generateId: () => 'fb_1',
      now: () => '2026-08-21T03:20:00.000Z',
      sendNotification,
    });

    expect(result).toEqual({ id: 'fb_1', replayed: false, notificationStatus: 'sent' });
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ id: 'fb_1', type: 'bug' }));
    expect(operations[0].sql).toContain('INSERT OR IGNORE INTO feedback_submissions');
    expect(operations.at(-1)?.sql).toContain("notification_status = 'sent'");
  });

  it('returns success after storage even when email notification fails', async () => {
    const { db, operations } = database();
    const result = await createFeedbackSubmission(validInput, 'idem-1234567890123456', {
      db,
      generateId: () => 'fb_2',
      now: () => '2026-08-21T03:20:00.000Z',
      sendNotification: vi.fn(async () => { throw new Error('resend_failed_500_unknown'); }),
    });

    expect(result).toEqual({ id: 'fb_2', replayed: false, notificationStatus: 'failed' });
    expect(operations.at(-1)?.sql).toContain("notification_status = 'failed'");
    expect(operations.at(-1)?.values).toContain('resend_failed_500_unknown');
  });

  it('replays an existing idempotency key without sending a second email', async () => {
    const { db } = database({ changes: 0, existingId: 'fb_existing' });
    const sendNotification = vi.fn();
    const result = await createFeedbackSubmission(validInput, 'idem-1234567890123456', {
      db,
      generateId: () => 'fb_new',
      now: () => '2026-08-21T03:20:00.000Z',
      sendNotification,
    });
    expect(result).toEqual({ id: 'fb_existing', replayed: true, notificationStatus: 'pending' });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
