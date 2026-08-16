import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  env: vi.fn(),
  requirePublisherToken: vi.fn(),
  requirePublisherScope: vi.fn(),
  prepareAtomicPublisherIdempotency: vi.fn(),
  atomicPublisherIdempotencyStatement: vi.fn(),
  replayAtomicPublisherIdempotency: vi.fn(),
}));

vi.mock('./env', () => ({ env: mocks.env }));
vi.mock('./blog-publisher-token', () => ({
  requirePublisherToken: mocks.requirePublisherToken,
  requirePublisherScope: mocks.requirePublisherScope,
}));
vi.mock('./blog-idempotency', () => ({
  withBlogIdempotency: vi.fn(),
  prepareAtomicPublisherIdempotency: mocks.prepareAtomicPublisherIdempotency,
  atomicPublisherIdempotencyStatement: mocks.atomicPublisherIdempotencyStatement,
  replayAtomicPublisherIdempotency: mocks.replayAtomicPublisherIdempotency,
}));
vi.mock('./blog-auth', () => ({
  BlogAccessError: class BlogAccessError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
  },
  blogPrivateHeaders: (response: Response) => response,
  requireBlog: vi.fn(),
  requireBlogWrite: vi.fn(),
}));

import { uploadPublisherBlogMedia } from './blog-media';
import { BlogAccessError } from './blog-auth';

function pngFile() {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  const file = new File([bytes], 'story-bank.png', { type: 'image/png' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  return file;
}

function uploadRequest() {
  const form = new FormData();
  form.set('file', pngFile());
  form.set('alt_text', 'Interview story bank framework');
  return {
    clone: () => ({ formData: async () => form }),
    headers: new Headers({ authorization: 'Bearer aict_pub_valid_secret', 'idempotency-key': 'media-op-1' }),
  } as unknown as Request;
}

describe('Publisher Blog media upload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    mocks.requirePublisherToken.mockResolvedValue({
      tokenId: 'tok-1', label: '圆圆', persistenceUserId: 'admin-1', scopes: ['media:upload'],
    });
    mocks.prepareAtomicPublisherIdempotency.mockResolvedValue({ claim: { actorUserId: 'publisher-token:tok-1', endpoint: '/v1/blog/publisher/media', resourceId: '', key: 'media-op-1', requestHash: 'hash', createdAt: '2026-08-16T00:00:00.000Z' } });
    mocks.atomicPublisherIdempotencyStatement.mockReturnValue({ kind: 'idempotency-statement' });
    mocks.replayAtomicPublisherIdempotency.mockResolvedValue(null);
  });

  it('requires the dedicated media upload scope', async () => {
    const db = { prepare: vi.fn() };
    mocks.env.mockReturnValue({ DB: db, BLOG_BUCKET: { put: vi.fn(), delete: vi.fn() } });

    await uploadPublisherBlogMedia(uploadRequest());

    expect(mocks.requirePublisherScope).toHaveBeenCalledWith(expect.objectContaining({ tokenId: 'tok-1' }), 'media:upload');
  });

  it('rejects a publisher token without media upload permission before storage', async () => {
    const bucket = { put: vi.fn(), delete: vi.fn() };
    mocks.env.mockReturnValue({ DB: { prepare: vi.fn() }, BLOG_BUCKET: bucket });
    mocks.requirePublisherScope.mockImplementationOnce(() => {
      throw new BlogAccessError(403, 'PUBLISHER_SCOPE_REQUIRED', 'Publisher token scope is insufficient.');
    });

    const response = await uploadPublisherBlogMedia(uploadRequest());

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: 'PUBLISHER_SCOPE_REQUIRED', message: 'Publisher token scope is insufficient.' } });
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('replays the same token upload without writing another object', async () => {
    const bucket = { put: vi.fn(), delete: vi.fn() };
    mocks.env.mockReturnValue({ DB: { prepare: vi.fn() }, BLOG_BUCKET: bucket });
    mocks.prepareAtomicPublisherIdempotency.mockResolvedValueOnce({
      replay: Response.json({ object_key: 'blog/2026/08/existing-cover' }, { status: 201 }),
    });

    const response = await uploadPublisherBlogMedia(uploadRequest());

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ object_key: 'blog/2026/08/existing-cover' });
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('removes the R2 object when the atomic D1 batch definitely fails', async () => {
    const db = {
      prepare: vi.fn(() => ({ bind() { return this; } })),
      batch: vi.fn().mockRejectedValue(new Error('D1 write failed')),
    };
    const bucket = { put: vi.fn().mockResolvedValue(undefined), delete: vi.fn().mockResolvedValue(undefined) };
    mocks.env.mockReturnValue({ DB: db, BLOG_BUCKET: bucket });

    const response = await uploadPublisherBlogMedia(uploadRequest());

    expect(response.status).toBe(503);
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(bucket.delete).toHaveBeenCalledWith(expect.stringMatching(/^blog\//));
  });

  it('uploads validated media and records the publisher identity', async () => {
    const statements: Array<{ sql: string; binds: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        const statement = { sql, binds: [] as unknown[] };
        statements.push(statement);
        return { bind(...binds: unknown[]) { statement.binds = binds; return this; } };
      },
      batch: vi.fn().mockResolvedValue([]),
    };
    const bucket = { put: vi.fn().mockResolvedValue(undefined), delete: vi.fn().mockResolvedValue(undefined) };
    mocks.env.mockReturnValue({ DB: db, BLOG_BUCKET: bucket });

    const response = await uploadPublisherBlogMedia(uploadRequest());
    const body = await response.json() as { object_key: string };

    expect(response.status).toBe(201);
    expect(body.object_key).toMatch(/^blog\/\d{4}\/\d{2}\/[a-f0-9]{32}$/);
    expect(bucket.put).toHaveBeenCalledWith(body.object_key, expect.any(ArrayBuffer), expect.objectContaining({ httpMetadata: expect.objectContaining({ contentType: 'image/png' }) }));
    expect(mocks.prepareAtomicPublisherIdempotency).toHaveBeenCalledWith(expect.anything(), 'publisher-token:tok-1', '/v1/blog/publisher/media', '', expect.anything());
    expect(mocks.atomicPublisherIdempotencyStatement).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 'publisher-token:tok-1' }), 201, expect.stringContaining(body.object_key));
    expect(statements.find((statement) => statement.sql.includes('INSERT INTO blog_media'))?.binds).toContain('admin-1');
    expect(JSON.stringify(statements.find((statement) => statement.sql.includes('INSERT INTO blog_audit_log'))?.binds)).toContain('tok-1');
  });
});
