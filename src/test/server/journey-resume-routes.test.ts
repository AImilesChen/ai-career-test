import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const routes: Array<[string, string[]]> = [
  ['src/app/api/v1/resume-projects/route.ts', ['GET', 'POST']],
  ['src/app/api/v1/resume-projects/[id]/route.ts', ['GET', 'PATCH', 'DELETE']],
  ['src/app/api/v1/resume-projects/[id]/drafts/route.ts', ['POST']],
  ['src/app/api/v1/resume-projects/[id]/versions/route.ts', ['POST']],
  ['src/app/api/v1/resume-suggestions/[id]/route.ts', ['PATCH']],
  ['src/app/api/v1/resume-evidence/[id]/route.ts', ['PATCH']],
  ['src/app/api/v1/resume-versions/[id]/exports/route.ts', ['POST']],
  ['src/app/api/v1/resume-exports/[id]/download/route.ts', ['GET']],
];

describe('Resume Builder v2 route and persistence contract', () => {
  it('exposes only the frozen Resume Builder v2 API surface', () => {
    for (const [path, methods] of routes) {
      expect(existsSync(`${root}/${path}`), path).toBe(true);
      const source = readFileSync(`${root}/${path}`, 'utf8');
      for (const method of methods) expect(source, `${path}:${method}`).toContain(`export async function ${method}`);
      if (path.includes('/download/')) {
        expect(source).toContain('mapJourneyError');
        expect(source).not.toContain('journeyRoute');
      } else {
        expect(source).toContain('journeyRoute');
      }
    }
  });

  it('adds private export metadata and idempotent response persistence without changing the frozen base migration', () => {
    const path = `${root}/migrations/0011_resume_builder_v2_exports.sql`;
    expect(existsSync(path)).toBe(true);
    const sql = readFileSync(path, 'utf8');
    expect(sql).toContain('ALTER TABLE resume_generation_jobs_v2 ADD COLUMN response_json TEXT');
    expect(sql).toContain('CREATE TABLE resume_exports_v2');
    for (const column of ['download_token_hash', 'download_expires_at', 'object_delete_at', 'revoked_at']) expect(sql).toContain(column);
    expect(sql).toMatch(/status TEXT NOT NULL CHECK\(status IN \([^)]*'expired'/);
    expect(sql).not.toMatch(/DROP\s+TABLE|DELETE\s+FROM/i);
  });

  it('rewrites the frozen public API paths and exposes exactly three noindex private consumers', () => {
    const nextConfig = readFileSync(`${root}/next.config.ts`, 'utf8');
    for (const rewrite of [
      '/v1/resume-projects',
      '/v1/resume-projects/:path*',
      '/v1/resume-suggestions/:path*',
      '/v1/resume-evidence/:path*',
      '/v1/resume-versions/:path*',
      '/v1/resume-exports/:path*',
    ]) expect(nextConfig).toContain(`source: '${rewrite}'`);
    for (const page of [
      'src/app/workspace/resumes/page.tsx',
      'src/app/workspace/resumes/new/page.tsx',
      'src/app/workspace/resumes/[id]/page.tsx',
    ]) {
      expect(existsSync(`${root}/${page}`), page).toBe(true);
      const source = readFileSync(`${root}/${page}`, 'utf8');
      expect(source).toContain('robots: { index: false, follow: false }');
      expect(source).toContain("referrer: 'no-referrer'");
    }
    const middleware = readFileSync(`${root}/src/middleware.ts`, 'utf8');
    expect(middleware).toContain("startsWith('/workspace/resumes')");
    const resumeListPage = readFileSync(`${root}/src/app/workspace/resumes/page.tsx`, 'utf8');
    expect(resumeListPage).toContain("export const dynamic = 'force-dynamic'");
    expect(resumeListPage).toContain("publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')");
    expect(middleware).not.toContain("response.headers.set('Cache-Control', 'private, no-store')");

    expect(nextConfig).toContain("source: '/workspace/:path*'");
    expect(nextConfig).toContain("{ key: 'Cache-Control', value: 'private, no-store' }");
    expect(nextConfig).toContain("{ key: 'Referrer-Policy', value: 'no-referrer' }");
    expect(nextConfig).toContain("{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }");
  });
});
