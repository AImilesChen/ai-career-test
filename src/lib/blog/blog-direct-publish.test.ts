import { describe, expect, it } from 'vitest';
import { normalizeNewBlogPostInput } from './contract';
import { blogActionErrorMessage } from '@/components/blog/blog-action-error';

describe('Blog direct publishing', () => {
  it('preserves every publishing field when a new draft is created', () => {
    const input = {
      title: 'A complete publishing title',
      slug: 'complete-publishing-title',
      excerpt: 'A complete excerpt that is long enough to satisfy the draft validation contract.',
      content_source: '## Complete article',
      category_id: 'career-change',
      tags: ['career', 'planning'],
      author_name: 'AI Career Test Editorial Team',
      author_bio: 'Practical, evidence-led career guidance.',
      cover_image_key: 'blog/2026/08/cover123',
      cover_image_alt: 'A professional testing a possible career change',
      seo_title: 'Test a Career Change Before You Commit',
      meta_description: 'Use a focused 30-day career experiment to test the work, required skills, and trade-offs before making a high-stakes career change.',
      og_title: 'Test a Career Change Before You Commit',
      og_description: 'A practical 30-day career experiment.',
      og_image_key: 'blog/2026/08/cover123',
      primary_query_intent: 'how to test a career change before quitting',
      intent_conflict_checked_at: '2026-08-16T10:00:00.000Z',
      disclaimer: 'Educational information only.',
      sources: [{ title: 'Source', url: 'https://example.com' }],
      related_post_ids: ['post-1'],
      related_existing_routes: ['/career-test'],
    };

    expect(normalizeNewBlogPostInput(input)).toEqual({
      ...input,
      tags_json: JSON.stringify(input.tags),
      sources_json: JSON.stringify(input.sources),
      related_post_ids_json: JSON.stringify(input.related_post_ids),
      related_existing_routes_json: JSON.stringify(input.related_existing_routes),
    });
  });

  it('shows every publish-gate field error instead of a generic failure', () => {
    expect(blogActionErrorMessage({
      error: {
        code: 'PUBLISH_GATE_FAILED',
        fields: [
          { field: 'seo_title', message: 'seo_title must contain 30-60 characters.' },
          { field: 'intent_conflict_checked_at', message: 'Intent conflict check is required.' },
        ],
      },
    }, 'publish failed.')).toBe(
      'Before publishing, fix: SEO title — seo_title must contain 30-60 characters. Intent conflict checked at — Intent conflict check is required.',
    );
  });
});
