import { describe, expect, it } from 'vitest';
import { anonymousAssessmentData } from '@/lib/server/reports';

describe('LLM report privacy boundary', () => {
  it('only forwards anonymous versioned scored results and strips identity and raw answers', () => {
    const scoring = { aiReadiness: 80, careerMatches: [{ title: 'Product Manager', matchScore: 92 }] };
    const result = anonymousAssessmentData({
      answers: '{"1":5}', email: 'person@example.com', user_id: 'usr_secret',
      totals: '{"skills":20}', strongest: 'skills', matches: '["Product Manager"]',
      result_json: JSON.stringify(scoring), algorithm_version: 'career-fit-v1.0.0', data_version: 'career-library-v1.0.0',
    });
    expect(result).toEqual({
      scoring,
      algorithmVersion: 'career-fit-v1.0.0',
      dataVersion: 'career-library-v1.0.0',
      legacySummary: { totals: { skills: 20 }, strongest: 'skills', matches: ['Product Manager'] },
    });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(JSON.stringify(result)).not.toContain('person@example.com');
    expect(JSON.stringify(result)).not.toContain('"1":5');
  });
});
