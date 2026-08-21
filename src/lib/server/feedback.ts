const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TYPES = new Set(['bug', 'suggestion', 'other']);
const DEVICES = new Set(['desktop', 'mobile', 'tablet', 'unknown']);

export type FeedbackType = 'bug' | 'suggestion' | 'other';
export type FeedbackDevice = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface FeedbackInput {
  type: FeedbackType;
  message: string;
  email: string | null;
  pagePath: string;
  browserCategory: string;
  deviceCategory: FeedbackDevice;
}

type ValidationResult =
  | { ok: true; value: FeedbackInput }
  | { ok: false; code: string; message: string };

export interface FeedbackDatabase {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number }; changes?: number }>;
      first<T>(): Promise<T | null>;
    };
  };
}

export interface FeedbackNotification {
  id: string;
  type: FeedbackType;
  message: string;
  email: string | null;
  pagePath: string;
  browserCategory: string;
  deviceCategory: FeedbackDevice;
  createdAt: string;
}

interface FeedbackDependencies {
  db: FeedbackDatabase;
  generateId: () => string;
  now: () => string;
  sendNotification: (feedback: FeedbackNotification) => Promise<{ id: string }>;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateFeedbackInput(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object') return { ok: false, code: 'invalid_request', message: 'Invalid feedback request.' };
  const value = raw as Record<string, unknown>;
  const type = text(value.type).toLowerCase();
  const message = text(value.message);
  const email = text(value.email);
  const pagePath = text(value.pagePath);
  const browserCategory = text(value.browserCategory);
  const deviceCategory = text(value.deviceCategory).toLowerCase();

  if (!TYPES.has(type)) return { ok: false, code: 'invalid_type', message: 'Choose Bug, Suggestion, or Other.' };
  if (!message) return { ok: false, code: 'message_required', message: 'Message is required.' };
  if (message.length > 2000) return { ok: false, code: 'message_too_long', message: 'Message must be 2,000 characters or fewer.' };
  if (email && (email.length > 254 || !EMAIL.test(email))) return { ok: false, code: 'invalid_email', message: 'Enter a valid email address or leave it blank.' };
  if (!pagePath || pagePath.length > 500 || !pagePath.startsWith('/') || pagePath.startsWith('//')) {
    return { ok: false, code: 'invalid_page_path', message: 'Invalid page context.' };
  }
  if (!browserCategory || browserCategory.length > 40) return { ok: false, code: 'invalid_browser', message: 'Invalid browser context.' };
  if (!DEVICES.has(deviceCategory)) return { ok: false, code: 'invalid_device', message: 'Invalid device context.' };

  return {
    ok: true,
    value: {
      type: type as FeedbackType,
      message,
      email: email || null,
      pagePath,
      browserCategory,
      deviceCategory: deviceCategory as FeedbackDevice,
    },
  };
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : 'notification_failed';
  const normalized = message.replace(/[^a-z0-9_-]/gi, '_').slice(0, 120);
  return normalized || 'notification_failed';
}

export async function createFeedbackSubmission(
  input: FeedbackInput,
  idempotencyKey: string,
  dependencies: FeedbackDependencies,
): Promise<{ id: string; replayed: boolean; notificationStatus: 'pending' | 'sent' | 'failed' }> {
  const id = dependencies.generateId();
  const createdAt = dependencies.now();
  const insert = await dependencies.db.prepare(`
    INSERT OR IGNORE INTO feedback_submissions
      (id, type, message, email, page_path, browser_category, device_category, idempotency_key, notification_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).bind(
    id,
    input.type,
    input.message,
    input.email,
    input.pagePath,
    input.browserCategory,
    input.deviceCategory,
    idempotencyKey,
    createdAt,
  ).run();
  const changes = Number(insert.meta?.changes ?? insert.changes ?? 0);
  if (changes === 0) {
    const existing = await dependencies.db.prepare('SELECT id FROM feedback_submissions WHERE idempotency_key = ?')
      .bind(idempotencyKey)
      .first<{ id: string }>();
    if (!existing?.id) throw new Error('feedback_idempotency_lookup_failed');
    return { id: existing.id, replayed: true, notificationStatus: 'pending' };
  }

  const notification = { id, ...input, createdAt };
  try {
    const sent = await dependencies.sendNotification(notification);
    try {
      await dependencies.db.prepare("UPDATE feedback_submissions SET notification_status = 'sent', notification_provider_id = ? WHERE id = ?")
        .bind(sent.id, id)
        .run();
    } catch {
      // Storage already succeeded; notification bookkeeping must not change the API outcome.
    }
    return { id, replayed: false, notificationStatus: 'sent' };
  } catch (error) {
    try {
      await dependencies.db.prepare("UPDATE feedback_submissions SET notification_status = 'failed', notification_error_code = ? WHERE id = ?")
        .bind(errorCode(error), id)
        .run();
    } catch {
      // Storage already succeeded; provider or bookkeeping failure remains non-blocking.
    }
    return { id, replayed: false, notificationStatus: 'failed' };
  }
}
