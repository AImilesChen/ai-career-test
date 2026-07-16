type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first(): Promise<Record<string, unknown> | null>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
};

export async function beginWebhookEvent(db: D1Like, eventId: string, eventType: string): Promise<boolean> {
  const now = new Date().toISOString();
  const inserted = await db.prepare(
    "INSERT OR IGNORE INTO stripe_webhook_events (event_id, event_type, status, created_at, updated_at) VALUES (?, ?, 'processing', ?, ?)",
  ).bind(eventId, eventType, now, now).run();
  if ((inserted.meta?.changes ?? 0) > 0) return true;

  const existing = await db.prepare('SELECT status FROM stripe_webhook_events WHERE event_id = ?').bind(eventId).first();
  if (existing?.status !== 'failed') return false;
  const retried = await db.prepare(
    "UPDATE stripe_webhook_events SET status = 'processing', error = NULL, updated_at = ? WHERE event_id = ? AND status = 'failed'",
  ).bind(now, eventId).run();
  return (retried.meta?.changes ?? 0) > 0;
}

export async function finishWebhookEvent(
  db: D1Like,
  eventId: string,
  status: 'processed' | 'failed',
  orderId: string | null,
  error: string | null = null,
): Promise<void> {
  await db.prepare(
    'UPDATE stripe_webhook_events SET status = ?, order_id = ?, error = ?, updated_at = ? WHERE event_id = ?',
  ).bind(status, orderId, error, new Date().toISOString(), eventId).run();
}