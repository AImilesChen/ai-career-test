import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  BLOG_CATEGORIES,
  canBlog,
  isBlogEnabled,
  mediaObjectKey,
  publicPostAvailability,
  readingStats,
  renderSafeMarkdown,
  transitionAllowed,
  validatePostInput,
} from './contract';

describe('Blog stage 4 frozen contract', () => {
  it('fails closed, freezes six categories, and isolates roles', () => {
    expect(isBlogEnabled(undefined)).toBe(false);
    expect(isBlogEnabled('true')).toBe(true);
    expect(BLOG_CATEGORIES.map((item) => item.slug)).toEqual([
      'career-planning', 'job-search', 'resume', 'interview', 'career-change', 'ai-future-of-work',
    ]);
    expect(canBlog(['editor'], 'publish')).toBe(false);
    expect(canBlog(['publisher'], 'publish')).toBe(true);
    expect(canBlog(['publisher'], 'manage_access')).toBe(false);
    expect(canBlog(['admin'], 'manage_access')).toBe(true);
  });

  it('enforces state/public revision isolation and all draft recovery paths', () => {
    expect(transitionAllowed('draft', 'published', ['editor'])).toBe(false);
    expect(transitionAllowed('draft', 'published', ['publisher'])).toBe(true);
    expect(transitionAllowed('scheduled', 'draft', ['publisher'])).toBe(true);
    expect(transitionAllowed('unpublished', 'draft', ['editor'])).toBe(true);
    expect(transitionAllowed('archived', 'draft', ['admin'])).toBe(true);
    expect(publicPostAvailability({ status: 'scheduled', publishedAt: null, publishedRevisionId: null }, new Date())).toBe(404);
    expect(publicPostAvailability({ status: 'unpublished', publishedAt: '2026-01-01T00:00:00.000Z', publishedRevisionId: 'rev-1' }, new Date())).toBe(410);
    expect(publicPostAvailability({ status: 'published', publishedAt: '2026-01-01T00:00:00.000Z', publishedRevisionId: 'rev-1' }, new Date('2026-02-01'))).toBe(200);
  });

  it('restricts R2 keys and sanitizes the supported Markdown subset', () => {
    expect(mediaObjectKey(new Date('2026-08-13T00:00:00Z'), '01HABC')).toBe('blog/2026/08/01HABC');
    expect(() => mediaObjectKey(new Date(), '../private')).toThrow();
    const html = renderSafeMarkdown('## Safe\n<script>alert(1)</script>\n[bad](javascript:alert(1)) **bold**');
    expect(html).toContain('<h2>Safe</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).not.toMatch(/<script|javascript:/i);
  });

  it('renders semantic headings, ordered lists, and inline emphasis without leaking Markdown', () => {
    const html = renderSafeMarkdown('## Decision framework\n### Lens one\n1. Compare the real work\n2. Check the trade-offs\n\n**Key idea:** Test before you commit.');
    expect(html).toContain('<h2>Decision framework</h2>');
    expect(html).toContain('<h3>Lens one</h3>');
    expect(html).toContain('<ol>\n<li>Compare the real work</li>\n<li>Check the trade-offs</li>\n</ol>');
    expect(html).toContain('<strong>Key idea:</strong> Test before you commit.');
    expect(html).not.toMatch(/<p>## |<p>\*\*/);
  });

  it('calculates readable word and reading-time statistics from Markdown source', () => {
    const stats = readingStats('## A heading\n\n' + Array.from({ length: 201 }, (_, index) => `word${index}`).join(' '));
    expect(stats).toEqual({ word_count: 203, reading_time_minutes: 2 });
  });

  it('excludes Markdown list markers from reading statistics', () => {
    const stats = readingStats('## A heading\n\n1. First visible item\n- Second visible item');
    expect(stats).toEqual({ word_count: 8, reading_time_minutes: 1 });
  });

  it('validates publish fields on the server', () => {
    expect(validatePostInput({ title: 'short', slug: 'admin', content_source: '<iframe>x</iframe>' }, true).map((e) => e.field))
      .toEqual(expect.arrayContaining(['title', 'slug', 'excerpt', 'content_source', 'seo_title', 'meta_description']));
  });

  it('freezes the complete admin API, idempotency, R2, and cron contracts', () => {
    const openapi = JSON.parse(readFileSync('contracts/blog/openapi.json', 'utf8')) as { paths: Record<string, unknown> };
    expect(Object.keys(openapi.paths)).toEqual(expect.arrayContaining([
      '/v1/admin/blog/media', '/v1/admin/blog/access', '/v1/admin/blog/tokens',
      '/v1/admin/blog/posts/{id}/revisions', '/v1/admin/blog/posts/{id}/revisions/{revision_id}/restore',
      '/v1/blog/publisher/posts', '/v1/blog/publisher/posts/{id}', '/v1/blog/publisher/posts/{id}/{publisher_action}',
    ]));
    const publisherPost = openapi.paths['/v1/blog/publisher/posts/{id}'] as Record<string, unknown>;
    expect(publisherPost).not.toHaveProperty('delete');
    expect(JSON.stringify(openapi.paths)).not.toContain('publisher_action\":[\"delete');
    const migration = readFileSync('migrations/0026_blog_additive.sql', 'utf8');
    expect(migration).toContain('blog_idempotency_keys');
    expect(migration).toContain('working_status');
    const idempotency = readFileSync('src/lib/server/blog-idempotency.ts', 'utf8');
    expect(idempotency).toContain('request_hash');
    expect(idempotency).toContain('IDEMPOTENCY_KEY_REUSED');
    const access = readFileSync('src/lib/server/blog-access.ts', 'utf8');
    expect(access).toContain('LAST_ADMIN_REQUIRED');
    const worker = readFileSync('worker-entry.mjs', 'utf8');
    const wrangler = readFileSync('wrangler.jsonc', 'utf8');
    expect(worker).toContain("controller.cron === '*/5 * * * *'");
    expect(worker).toContain("controller.cron !== '17 3 * * *'");
    expect(wrangler).toContain('"*/5 * * * *"');
    expect(wrangler).toContain('"BLOG_BUCKET"');
    const editor = readFileSync('src/components/blog/BlogEditor.tsx', 'utf8');
    const media = readFileSync('src/lib/server/blog-media.ts', 'utf8');
    expect(editor).toContain('type="file"');
    expect(editor).toContain("fetch('/v1/admin/blog/media'");
    expect(media).toContain('object_key: key');
  });

  it('keeps published article metadata and structured data aligned with the SEO contract', () => {
    const page = readFileSync('src/app/blog/[slug]/page.tsx', 'utf8');
    const publicReader = readFileSync('src/lib/server/blog.ts', 'utf8');
    expect(page).toContain("title: { absolute: post.seo_title }");
    expect(page).toContain("url: `/blog/${post.slug}`");
    expect(page).toContain("'@type': 'BreadcrumbList'");
    expect(page).toContain('JSON.stringify([articleSchema, breadcrumbSchema])');
    expect(page).toContain('Updated {new Date(post.updated_at)');
    expect(publicReader).toContain('og_title: source.og_title');
    expect(publicReader).toContain('og_image_url: source.og_image_key');
  });
});
