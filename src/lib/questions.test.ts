import { describe, expect, it } from 'vitest';
import { choices, questions, score } from './questions';

describe('career test question contract', () => {
  it('provides 40 questions split evenly across four dimensions', () => {
    expect(questions).toHaveLength(40);
    expect(new Set(questions.map((question) => question.id)).size).toBe(40);
    expect(choices.map((choice) => choice.value)).toEqual([1, 2, 3, 4, 5]);

    const counts = questions.reduce<Record<string, number>>((all, question) => {
      all[question.dimension] = (all[question.dimension] ?? 0) + 1;
      return all;
    }, {});

    expect(counts).toEqual({ interests: 10, personality: 10, values: 10, skills: 10 });
  });

  it('selects skills when skills answers have the strongest total', () => {
    const answers = Object.fromEntries(
      questions.map((question) => [question.id, question.dimension === 'skills' ? 5 : 1]),
    );

    const result = score(answers);

    expect(result.strongest).toBe('skills');
    expect(result.totals).toEqual({ interests: 10, personality: 10, values: 10, skills: 50 });
    expect(result.matches).toEqual([
      'Data Analyst',
      'Digital Operations Specialist',
      'AI Enablement Coordinator',
    ]);
  });

  it('treats unanswered questions as zero without producing invalid totals', () => {
    const result = score({ 1: 5, 11: 4, 21: 3, 31: 2 });

    expect(result.totals).toEqual({ interests: 5, personality: 4, values: 3, skills: 2 });
    expect(Object.values(result.totals).every(Number.isFinite)).toBe(true);
  });
});
