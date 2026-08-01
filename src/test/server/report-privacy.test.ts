import { describe, expect, it } from 'vitest';
import { anonymousAssessmentData, buildReportPrompt } from '@/lib/server/reports';

describe('LLM report privacy boundary', () => {
  it('constrains DeepSeek to a compact ten-section report that fits the request timeout', () => {
    const prompt = buildReportPrompt({ scoring: { totals: { skills: 66 } } });
    for (let section = 1; section <= 10; section += 1) {
      expect(prompt).toContain(`## ${section}.`);
    }
    expect(prompt).toContain('exactly 2 concise sentences each');
    expect(prompt).toContain('exactly 5 one-sentence bullets');
    expect(prompt).toContain('Complete all headings');
    expect(prompt).not.toContain('detailed, personalized');
  });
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
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/secret|person@example\.com|"1":5|private narrative|private question/i);
    expect(serialized).not.toMatch(/email|answers|coachText|roadmap|privateNotes|injectedEmail/);
  });
});
