import { describe, expect, it } from 'vitest';
import { buildReportPrompt, reportContext } from '@/lib/server/career-report';
import { anonymousAssessmentData } from '@/lib/server/reports';

describe('LLM report privacy boundary', () => {
  it('uses a field allowlist and strips identity, raw answers, free text, and unknown future fields', () => {
    const scoring = {
      riasec: { investigative: 88, injectedEmail: 'person@example.com' },
      bigFive: { openness: 72 },
      workValues: { growth: 81 },
      skills: { analysis: 90 },
      aiReadiness: { learning: 75, overall: 78 },
      totals: { interests: 70, skills: 84 },
      strongest: 'skills',
      careerMatches: [{
        title: 'Project Manager', matchScore: 92, interestFit: 87,
        personalityFit: 80, valuesFit: 91, skillsFit: 88, aiLeverageScore: 75,
        privateNotes: 'secret career story',
      }, {
        title: 'person@example.com', matchScore: 99,
      }],
      roadmap: { day30: ['My private narrative'] },
      email: 'person@example.com',
      answers: { 1: 5 },
      coachText: 'My private question',
    };
    const result = anonymousAssessmentData({
      answers: '{"1":5}', email: 'person@example.com', user_id: 'usr_secret',
      totals: '{"skills":20}', strongest: 'skills', matches: '["Project Manager"]',
      result_json: JSON.stringify(scoring), algorithm_version: 'career-fit-v1.0.0', data_version: 'career-library-v1.0.0',
    });
    expect(result).toEqual({
      scoring: {
        riasec: { investigative: 88 },
        bigFive: { openness: 72 },
        workValues: { growth: 81 },
        skills: { analysis: 90 },
        aiReadiness: { learning: 75, overall: 78 },
        totals: { interests: 70, skills: 84 },
        strongest: 'skills',
        careerMatches: [{
          careerId: 'project-manager', matchScore: 92, interestFit: 87,
          personalityFit: 80, valuesFit: 91, skillsFit: 88, aiLeverageScore: 75,
        }],
      },
      algorithmVersion: 'career-fit-v1.0.0',
      dataVersion: 'career-library-v1.0.0',
      legacySummary: { totals: { skills: 20 }, strongest: 'skills', careerIds: ['project-manager'] },
    });
    const serialized = JSON.stringify(result) + buildReportPrompt(reportContext(result));
    expect(serialized).not.toMatch(/secret|person@example\.com|"1":5|private narrative|private question/i);
    expect(serialized).not.toMatch(/email|answers|coachText|roadmap|privateNotes|injectedEmail/);
  });
});
