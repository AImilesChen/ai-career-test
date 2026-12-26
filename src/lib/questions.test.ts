import { score as legacyScore } from './legacy-questions';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHM_VERSION,
  DATA_VERSION,
  choices,
  questions,
  score,
  validateCompleteAnswers,
} from './questions';

function allAnswers(value = 3): Record<number, number> {
  return Object.fromEntries(questions.map((question) => [question.id, value]));
}

describe('career assessment contract', () => {
  it('defines exactly 40 uniquely identified 1-5 Likert questions with explicit scoring keys', () => {
    expect(questions).toHaveLength(40);
    expect(new Set(questions.map((question) => question.id)).size).toBe(40);
    expect(choices.map((choice) => choice.value)).toEqual([1, 2, 3, 4, 5]);
    expect(questions.every((question) => question.scales.length > 0)).toBe(true);
  });

  it('rejects incomplete, unknown, non-integer, and out-of-range answers', () => {
    expect(validateCompleteAnswers({})).toEqual(expect.objectContaining({ valid: false }));
    expect(validateCompleteAnswers({ ...allAnswers(), 41: 3 })).toEqual(expect.objectContaining({ valid: false }));
    expect(validateCompleteAnswers({ ...allAnswers(), 1: 2.5 })).toEqual(expect.objectContaining({ valid: false }));
    expect(validateCompleteAnswers({ ...allAnswers(), 1: 6 })).toEqual(expect.objectContaining({ valid: false }));
    expect(validateCompleteAnswers(allAnswers())).toEqual({ valid: true, answers: allAnswers() });
  });

  it('produces versioned normalized psychology, skills, AI readiness, and five ranked career matches', () => {
    const result = score({ ...allAnswers(3), 2: 5, 21: 5, 33: 5 });

    expect(result.algorithmVersion).toBe(ALGORITHM_VERSION);
    expect(result.dataVersion).toBe(DATA_VERSION);
    expect(Object.keys(result.riasec)).toEqual(['realistic', 'investigative', 'artistic', 'social', 'enterprising', 'conventional']);
    expect(Object.keys(result.bigFive)).toEqual(['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionalStability']);
    expect(Object.keys(result.workValues)).toEqual(['stability', 'autonomy', 'impact', 'compensation', 'growth', 'creativity']);
    expect(Object.keys(result.skills)).toEqual(['communication', 'analysis', 'digitalFluency', 'planning', 'adaptability']);
    expect(result.aiReadiness.overall).toBeGreaterThanOrEqual(0);
    expect(result.aiReadiness.overall).toBeLessThanOrEqual(100);
    expect(result.careerMatches).toHaveLength(5);
    expect(result.matches).toEqual(result.careerMatches.map((match) => match.title));
    expect(result.careerMatches.every((match) => typeof match.matchScore === 'number' && match.matchScore >= 0 && match.matchScore <= 100)).toBe(true);
    expect(result.careerMatches.every((match) => match.skillGaps.length > 0 && match.aiLeverage.length > 0)).toBe(true);
    expect(result.roadmap).toEqual(expect.objectContaining({ day30: expect.any(Array), day60: expect.any(Array), day90: expect.any(Array) }));
  });

  it('golden profile ranks analytical careers for investigative, analysis, and AI-ready answers', () => {
    const answers = allAnswers(2);
    for (const id of [2, 18, 19, 21, 35, 36, 37, 38, 39, 40]) answers[id] = 5;
    const result = score(answers);

    expect(result.riasec.investigative).toBeGreaterThan(result.riasec.realistic);
    expect(result.skills.analysis).toBeGreaterThanOrEqual(75);
    expect(result.aiReadiness.overall).toBeGreaterThanOrEqual(75);
    expect(result.matches.slice(0, 3)).toContain('Economists');
    expect(legacyScore(answers).matches.slice(0, 3)).toContain('Data Analyst');
  });

  it('is deterministic for identical answers', () => {
    const answers = allAnswers(4);
    expect(score(answers)).toEqual(score(answers));
  });
});
