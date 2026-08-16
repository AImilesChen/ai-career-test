#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';

const base = (process.env.BLOG_PUBLISH_API_BASE || 'https://aicareertest.work').replace(/\/$/, '');
const token = process.env.BLOG_PUBLISH_TOKEN;
if (!token) { console.error('BLOG_PUBLISH_TOKEN is required.'); process.exit(2); }

const args = process.argv.slice(2);
function takeOption(name) {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value) { console.error(`${name} requires a value.`); process.exit(2); }
  args.splice(index, 2);
  return value;
}
const suppliedIdempotencyKey = takeOption('--idempotency-key');
const altText = takeOption('--alt');
const [command, id, option, value, file] = args;
const headers = { Authorization: `Bearer ${token}` };
const jsonHeaders = { 'Content-Type': 'application/json' };
async function bodyFrom(path) { return JSON.parse(await readFile(path, 'utf8')); }
async function call(path, init = {}) {
  const response = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { console.error(JSON.stringify(body, null, 2)); process.exit(1); }
  console.log(JSON.stringify(body, null, 2));
}
function idempotencyKey() {
  const key = suppliedIdempotencyKey || randomUUID();
  if (key.length > 120) { console.error('--idempotency-key must be 120 characters or fewer.'); process.exit(2); }
  console.error(`Idempotency-Key: ${key}`);
  console.error('Reuse this exact key if the request result is ambiguous or a retry is required.');
  return key;
}
function imageMime(path) {
  const extension = extname(path).toLowerCase();
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extension];
  if (!mime) { console.error('Upload supports PNG, JPEG, and WebP images only.'); process.exit(2); }
  return mime;
}

if (command === 'list' && args.length === 1) await call('/v1/blog/publisher/posts');
else if (command === 'get' && id && args.length === 2) await call(`/v1/blog/publisher/posts/${encodeURIComponent(id)}`);
else if (command === 'create' && id && args.length === 2) await call('/v1/blog/publisher/posts', { method: 'POST', headers: { ...jsonHeaders, 'Idempotency-Key': idempotencyKey() }, body: JSON.stringify(await bodyFrom(id)) });
else if (command === 'update' && id && option === '--version' && value && file && args.length === 5) await call(`/v1/blog/publisher/posts/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { ...jsonHeaders, 'If-Match': value }, body: JSON.stringify(await bodyFrom(file)) });
else if ((command === 'publish' || command === 'unpublish') && id && option === '--version' && value && args.length === 4) await call(`/v1/blog/publisher/posts/${encodeURIComponent(id)}/${command}`, { method: 'POST', headers: { ...jsonHeaders, 'If-Match': value, 'Idempotency-Key': idempotencyKey() }, body: JSON.stringify({ change_summary: `Publisher tool ${command}` }) });
else if (command === 'upload' && id && args.length === 2) {
  const form = new FormData();
  form.set('file', new Blob([await readFile(id)], { type: imageMime(id) }), basename(id));
  if (altText) form.set('alt_text', altText);
  await call('/v1/blog/publisher/media', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey() }, body: form });
}
else {
  console.error('Usage:\n  blog-publisher.mjs list\n  blog-publisher.mjs get <post-id>\n  blog-publisher.mjs create <article.json> [--idempotency-key <key>]\n  blog-publisher.mjs upload <image> [--alt <text>] [--idempotency-key <key>]\n  blog-publisher.mjs update <post-id> --version <n> <article.json>\n  blog-publisher.mjs publish <post-id> --version <n> [--idempotency-key <key>]\n  blog-publisher.mjs unpublish <post-id> --version <n> [--idempotency-key <key>]');
  process.exit(2);
}
