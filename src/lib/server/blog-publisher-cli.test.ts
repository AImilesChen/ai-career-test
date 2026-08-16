import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

describe('blog publisher CLI idempotency', () => {
  it('sends the caller-provided key and tells the caller to reuse it', async () => {
    let observedKey = '';
    const server = createServer((request, response) => {
      observedKey = String(request.headers['idempotency-key'] || '');
      request.resume();
      request.on('end', () => { response.writeHead(201, { 'content-type': 'application/json' }); response.end('{"id":"post-1"}'); });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    const directory = await mkdtemp(join(tmpdir(), 'blog-publisher-cli-'));
    const article = join(directory, 'article.json');
    await writeFile(article, JSON.stringify({ title: 'Test' }));
    try {
      const result = await execFileAsync(process.execPath, ['scripts/blog-publisher.mjs', 'create', article, '--idempotency-key', 'retry-key-123'], {
        cwd: process.cwd(),
        env: { ...process.env, BLOG_PUBLISH_TOKEN: 'aict_pub_test_secret', BLOG_PUBLISH_API_BASE: `http://127.0.0.1:${address.port}` },
      });
      expect(observedKey).toBe('retry-key-123');
      expect(result.stderr).toContain('Idempotency-Key: retry-key-123');
      expect(result.stderr).toContain('Reuse this exact key');
    } finally {
      server.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('requires and sends the current version when publishing', async () => {
    let observed = { method: '', path: '', key: '', ifMatch: '' };
    const server = createServer((request, response) => {
      observed = {
        method: request.method || '',
        path: request.url || '',
        key: String(request.headers['idempotency-key'] || ''),
        ifMatch: String(request.headers['if-match'] || ''),
      };
      request.resume();
      request.on('end', () => { response.writeHead(200, { 'content-type': 'application/json' }); response.end('{"id":"post-1","status":"published"}'); });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      await execFileAsync(process.execPath, ['scripts/blog-publisher.mjs', 'publish', 'post-1', '--version', '2', '--idempotency-key', 'publish-key-123'], {
        cwd: process.cwd(),
        env: { ...process.env, BLOG_PUBLISH_TOKEN: 'aict_pub_test_secret', BLOG_PUBLISH_API_BASE: `http://127.0.0.1:${address.port}` },
      });
      expect(observed).toEqual({ method: 'POST', path: '/v1/blog/publisher/posts/post-1/publish', key: 'publish-key-123', ifMatch: '2' });
    } finally {
      server.close();
    }
  });

  it('uploads a local image as multipart media with alt text and idempotency', async () => {
    let observed = { method: '', path: '', contentType: '', key: '', body: '' };
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        observed = {
          method: request.method || '',
          path: request.url || '',
          contentType: String(request.headers['content-type'] || ''),
          key: String(request.headers['idempotency-key'] || ''),
          body: Buffer.concat(chunks).toString('latin1'),
        };
        response.writeHead(201, { 'content-type': 'application/json' });
        response.end('{"object_key":"blog/2026/08/cover123"}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    const directory = await mkdtemp(join(tmpdir(), 'blog-publisher-media-cli-'));
    const image = join(directory, 'story-bank.png');
    await writeFile(image, new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]));
    try {
      await execFileAsync(process.execPath, ['scripts/blog-publisher.mjs', 'upload', image, '--alt', 'Interview story bank cover', '--idempotency-key', 'media-key-123'], {
        cwd: process.cwd(),
        env: { ...process.env, BLOG_PUBLISH_TOKEN: 'aict_pub_test_secret', BLOG_PUBLISH_API_BASE: `http://127.0.0.1:${address.port}` },
      });
      expect(observed).toMatchObject({ method: 'POST', path: '/v1/blog/publisher/media', key: 'media-key-123' });
      expect(observed.contentType).toContain('multipart/form-data; boundary=');
      expect(observed.body).toContain('story-bank.png');
      expect(observed.body).toContain('Interview story bank cover');
    } finally {
      server.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
