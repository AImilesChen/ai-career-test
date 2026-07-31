import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const pages: Record<string, string> = {
  'workspace/interview-practice/page.tsx': 'PRIVATE_INTERVIEW_PRACTICE_ENABLED',
  'workspace/interview-practice/new/page.tsx': 'PRIVATE_INTERVIEW_PRACTICE_ENABLED',
  'workspace/interview-practice/[practice_id]/page.tsx': 'PRIVATE_INTERVIEW_PRACTICE_ENABLED',
  'workspace/resumes/page.tsx': 'RESUME_BUILDER_V2_ENABLED',
  'workspace/resumes/new/page.tsx': 'RESUME_BUILDER_V2_ENABLED',
  'workspace/resumes/[id]/page.tsx': 'RESUME_BUILDER_V2_ENABLED',
  'workspace/cover-letters/page.tsx': 'COVER_LETTER_BUILDER_ENABLED',
  'workspace/cover-letters/new/page.tsx': 'COVER_LETTER_BUILDER_ENABLED',
  'workspace/cover-letters/[project_id]/page.tsx': 'COVER_LETTER_BUILDER_ENABLED',
  'workspace/mock-interviews/page.tsx': 'TEXT_MOCK_INTERVIEW_ENABLED',
  'workspace/mock-interviews/new/page.tsx': 'TEXT_MOCK_INTERVIEW_ENABLED',
  'workspace/mock-interviews/[session_id]/page.tsx': 'TEXT_MOCK_INTERVIEW_ENABLED',
  'workspace/negotiations/page.tsx': 'NEGOTIATION_PLANNER_ENABLED',
  'workspace/negotiations/new/page.tsx': 'NEGOTIATION_PLANNER_ENABLED',
  'workspace/negotiations/[case_id]/page.tsx': 'NEGOTIATION_PLANNER_ENABLED',
  'workspace/action-links/page.tsx': 'JOURNEY_TASK_LINKS_ENABLED',
};

describe('runtime Journey workspace feature gates', () => {
  it('evaluates private workspace flags at request time instead of baking them into middleware', () => {
    for (const [relativePath, flag] of Object.entries(pages)) {
      const source = readFileSync(resolve(process.cwd(), 'src/app', relativePath), 'utf8');
      expect(source).toContain("export const dynamic = 'force-dynamic'");
      expect(source).toContain('publicJourneyEnabled');
      expect(source).toContain(`publicJourneyEnabled('${flag}')`);
      expect(source).toContain('notFound()');
    }

    const middleware = readFileSync(resolve(process.cwd(), 'src/middleware.ts'), 'utf8');
    expect(middleware).not.toContain("!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED')");
    expect(middleware).not.toContain("!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')");
    expect(middleware).not.toContain("!publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')");
    expect(middleware).not.toContain("!publicJourneyEnabled('TEXT_MOCK_INTERVIEW_ENABLED')");
    expect(middleware).not.toContain("!publicJourneyEnabled('NEGOTIATION_PLANNER_ENABLED')");
    expect(middleware).not.toContain("!publicJourneyEnabled('JOURNEY_TASK_LINKS_ENABLED')");
  });
});
