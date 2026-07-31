import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const routes: Array<[string, string[]]> = [
  ['src/app/api/v1/cover-letter-projects/route.ts', ['GET', 'POST']],
  ['src/app/api/v1/cover-letter-projects/[id]/route.ts', ['GET', 'PATCH', 'DELETE']],
  ['src/app/api/v1/cover-letter-projects/[id]/drafts/route.ts', ['POST']],
  ['src/app/api/v1/cover-letter-projects/[id]/versions/route.ts', ['POST']],
  ['src/app/api/v1/cover-letter-suggestions/[id]/route.ts', ['PATCH']],
  ['src/app/api/v1/cover-letter-versions/[id]/exports/route.ts', ['POST']],
  ['src/app/api/v1/cover-letter-exports/[id]/download/route.ts', ['GET']],
];

describe('Batch5 Cover Letter API and privacy surface', () => {
  it('exposes only the frozen API consumers and noindex pages', () => {
    for (const [path, methods] of routes) {
      expect(existsSync(`${root}/${path}`), path).toBe(true);
      const source = readFileSync(`${root}/${path}`, 'utf8');
      for (const method of methods) expect(source).toContain(`export async function ${method}`);
    }
    for (const page of ['src/app/workspace/cover-letters/page.tsx', 'src/app/workspace/cover-letters/new/page.tsx', 'src/app/workspace/cover-letters/[project_id]/page.tsx']) {
      expect(existsSync(`${root}/${page}`), page).toBe(true);
      expect(readFileSync(`${root}/${page}`, 'utf8')).toContain('robots: { index: false, follow: false }');
    }
  });

  it('has additive private export and CAS persistence without an outbound AI or send path', () => {
    const migration = readFileSync(`${root}/migrations/0013_cover_letter_builder.sql`, 'utf8');
    expect(migration).toContain('CREATE TABLE cover_letter_exports');
    expect(migration).toContain('download_token_hash');
    expect(migration).toContain('object_delete_at');
    expect(migration).not.toMatch(/DROP\s+TABLE|DELETE\s+FROM/i);
    const service = readFileSync(`${root}/src/lib/server/journey-cover-letter.ts`, 'utf8');
    expect(service).toContain("requireJourneyAccess(request, 'COVER_LETTER_BUILDER_ENABLED')");
    expect(service).toContain("module_code,action_code");
    expect(service).not.toMatch(/OPENROUTER|OPENAI|fetch\s*\(|RESEND|sendEmail|sendMessage/i);
  });

  it('rewrites every public contract and keeps the request-time page flag as the gate', () => {
    const config = readFileSync(`${root}/next.config.ts`, 'utf8');
    for (const path of ['/v1/cover-letter-projects', '/v1/cover-letter-projects/:path*', '/v1/cover-letter-suggestions/:path*', '/v1/cover-letter-versions/:path*', '/v1/cover-letter-exports/:path*']) expect(config).toContain(`source: '${path}'`);
    const middleware = readFileSync(`${root}/src/middleware.ts`, 'utf8');
    expect(middleware).toContain("startsWith('/workspace/cover-letters')");
    const page = readFileSync(`${root}/src/app/workspace/cover-letters/page.tsx`, 'utf8');
    expect(page).toContain("export const dynamic = 'force-dynamic'");
    expect(page).toContain("publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')");
  });
});
