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
});
