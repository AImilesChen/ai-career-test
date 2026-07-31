import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const routes: Array<[string, string[]]> = [
  ['src/app/api/v1/mock-interviews/route.ts', ['GET', 'POST']],
  ['src/app/api/v1/mock-interviews/[id]/route.ts', ['GET', 'DELETE']],
  ['src/app/api/v1/mock-interviews/[id]/answers/route.ts', ['POST']],
  ['src/app/api/v1/mock-interviews/[id]/next/route.ts', ['POST']],
  ['src/app/api/v1/mock-interviews/[id]/complete/route.ts', ['POST']],
  ['src/app/api/v1/mock-interviews/[id]/transitions/route.ts', ['POST']],
  ['src/app/api/v1/negotiation-cases/route.ts', ['GET', 'POST']],
  ['src/app/api/v1/negotiation-cases/[id]/route.ts', ['GET', 'PATCH', 'DELETE']],
  ['src/app/api/v1/negotiation-cases/[id]/scenarios/route.ts', ['POST']],
  ['src/app/api/v1/negotiation-cases/[id]/scripts/route.ts', ['POST']],
];

describe('Batch6 route, privacy, and feature-flag surface', () => {
  it('exposes exactly the frozen Mock Interview and Negotiation APIs and noindex pages', () => {
    for (const [path, methods] of routes) {
      expect(existsSync(`${root}/${path}`), path).toBe(true);
      const source = readFileSync(`${root}/${path}`, 'utf8');
      for (const method of methods) expect(source).toContain(`export async function ${method}`);
    }
    for (const page of [
      'src/app/workspace/mock-interviews/page.tsx', 'src/app/workspace/mock-interviews/new/page.tsx', 'src/app/workspace/mock-interviews/[session_id]/page.tsx',
      'src/app/workspace/negotiations/page.tsx', 'src/app/workspace/negotiations/new/page.tsx', 'src/app/workspace/negotiations/[case_id]/page.tsx',
    ]) {
      expect(existsSync(`${root}/${page}`), page).toBe(true);
      expect(readFileSync(`${root}/${page}`, 'utf8')).toContain('robots: { index: false, follow: false }');
    }
  });

  it('uses additive persistence, owner gates, 30-day retention, and no outbound providers', () => {
    const migration = readFileSync(`${root}/migrations/0014_batch6_mock_negotiation.sql`, 'utf8');
    expect(migration).toContain('mock_interview_jobs');
    expect(migration).toContain('negotiation_generation_jobs');
    expect(migration).toContain('response_json');
    expect(migration).not.toMatch(/DROP\s+TABLE/i);
    const service = readFileSync(`${root}/src/lib/server/journey-batch6.ts`, 'utf8');
    expect(service).toContain("requireJourneyAccess(request, 'TEXT_MOCK_INTERVIEW_ENABLED')");
    expect(service).toContain("requireJourneyAccess(request, 'NEGOTIATION_PLANNER_ENABLED')");
    expect(service).toContain('30 * DAY');
    expect(service).not.toMatch(/OPENROUTER|OPENAI|fetch\s*\(|RESEND|sendEmail|sendMessage|placeCall|market.?rate|percentile/i);
  });

  it('rewrites both API families and fails closed at request-time page flags', () => {
    const config = readFileSync(`${root}/next.config.ts`, 'utf8');
    for (const path of ['/v1/mock-interviews', '/v1/mock-interviews/:path*', '/v1/negotiation-cases', '/v1/negotiation-cases/:path*']) expect(config).toContain(`source: '${path}'`);
    const middleware = readFileSync(`${root}/src/middleware.ts`, 'utf8');
    expect(middleware).toContain("startsWith('/workspace/mock-interviews')");
    expect(middleware).toContain("startsWith('/workspace/negotiations')");
    const mockPage = readFileSync(`${root}/src/app/workspace/mock-interviews/page.tsx`, 'utf8');
    expect(mockPage).toContain("export const dynamic = 'force-dynamic'");
    expect(mockPage).toContain("publicJourneyEnabled('TEXT_MOCK_INTERVIEW_ENABLED')");
    const negotiationPage = readFileSync(`${root}/src/app/workspace/negotiations/page.tsx`, 'utf8');
    expect(negotiationPage).toContain("export const dynamic = 'force-dynamic'");
    expect(negotiationPage).toContain("publicJourneyEnabled('NEGOTIATION_PLANNER_ENABLED')");
  });
});
