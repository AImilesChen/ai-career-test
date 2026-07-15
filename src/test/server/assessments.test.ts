import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { score, choices } from '@/lib/questions';

describe('assessment scoring', () => {
  it('scores all 40 questions', () => {
    const answers: Record<number, number> = {};
    for (let i = 1; i <= 40; i++) answers[i] = 3;
    const result = score(answers);
    expect(Object.keys(result.totals)).toHaveLength(4);
    expect(['interests', 'personality', 'values', 'skills']).toContain(result.strongest);
    expect(result.matches.length).toBeGreaterThan(0);
  });

  it('respects valid choice range', () => {
    expect(choices.map((c) => c.value)).toEqual([1, 2, 3, 4, 5]);
  });
});

import { serializeAnswers, deserializeAnswers } from '@/lib/server/assessments';

describe('answer serialization', () => {
  it('roundtrips', () => {
    const answers = { 1: 2, 5: 4 };
    const json = serializeAnswers(answers);
    expect(deserializeAnswers(json)).toEqual(answers);
  });
});
