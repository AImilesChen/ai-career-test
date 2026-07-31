import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogLaunchDecision, validateCatalogImport } from './journey-catalog';

const root = process.cwd();

function records(directory: string): Record<string, unknown>[] {
  const full = path.join(root, directory);
  return fs.readdirSync(full)
    .filter((file) => file.endsWith('.json') && file !== 'manifest.json')
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(full, file), 'utf8')) as Record<string, unknown>);
}

function words(value: unknown): number {
  return JSON.stringify(value).replace(/[{}\[\]",:]/g, ' ').split(/\s+/).filter(Boolean).length;
}

describe('versioned production catalog source', () => {
  it('contains a publishable 24-entry, six-family US career corpus', () => {
    const values = records('content/catalog/careers');
    const families = new Set(values.map((record) => String(record.family)));
    expect(values).toHaveLength(24);
    expect(families.size).toBe(6);
    expect(catalogLaunchDecision('career', values.length, families.size).ready).toBe(true);
    expect(validateCatalogImport('career', values)).toEqual({ valid: true, errors: [] });
    for (const value of values) {
      expect(value.region).toBe('US');
      expect(words({ summary: value.summary, content: value.content })).toBeGreaterThanOrEqual(320);
    }
  });

  it('contains a publishable 60-entry interview corpus across all four types', () => {
    const values = records('content/catalog/interview-prep');
    const types = new Set(values.map((record) => String(record.interviewType)));
    expect(values).toHaveLength(60);
    expect(types).toEqual(new Set(['behavioral', 'situational', 'role-specific', 'self-check']));
    expect(catalogLaunchDecision('interview', values.length, types.size).ready).toBe(true);
    expect(validateCatalogImport('interview', values)).toEqual({ valid: true, errors: [] });
    for (const value of values) expect(words(value)).toBeGreaterThanOrEqual(180);
  });

  it('uses verified government or O*NET sources and transparent editorial review records', () => {
    const values = [...records('content/catalog/careers'), ...records('content/catalog/interview-prep')];
    const slugs = new Set<string>();
    for (const value of values) {
      const slug = String(value.slug);
      expect(slugs.has(slug)).toBe(false);
      slugs.add(slug);
      const sources = value.sources as Array<Record<string, unknown>>;
      const reviews = value.reviews as Array<Record<string, unknown>>;
      expect(sources.length).toBeGreaterThan(0);
      for (const source of sources) {
        const host = new URL(String(source.url)).hostname;
        expect(['www.onetonline.org', 'www.opm.gov', 'www.careeronestop.org']).toContain(host);
        expect(String(source.license)).toMatch(/original editorial summary|public-domain/i);
      }
      expect(reviews).toContainEqual(expect.objectContaining({
        decision: 'approved', reviewerId: 'aict-editorial-review', version: 1,
      }));
    }
  });
});
