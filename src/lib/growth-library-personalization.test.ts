import { describe, expect, it } from 'vitest';
import { buildInterviewRecommendations } from './growth-library-personalization';

const item = (id: string, type: string, careerTags: string[]) => ({ id, type, careerTags });

describe('Growth interview library personalization', () => {
  it('recommends eight direction-matched items while balancing interview types', () => {
    const items = [
      item('b1', 'behavioral', ['all-careers', 'data-analyst']), item('b2', 'behavioral', ['all-careers', 'data-analyst']),
      item('s1', 'situational', ['all-careers', 'data-analyst']), item('s2', 'situational', ['all-careers', 'data-analyst']),
      item('r1', 'role-specific', ['all-careers', 'data-analyst']), item('r2', 'role-specific', ['all-careers', 'data-analyst']),
      item('c1', 'self-check', ['all-careers', 'data-analyst']), item('c2', 'self-check', ['all-careers', 'data-analyst']),
      item('other', 'behavioral', ['all-careers', 'engineering']),
    ];

    expect(buildInterviewRecommendations(items, 'data-analyst')).toEqual({
      itemIds: ['b1', 's1', 'r1', 'c1', 'b2', 's2', 'r2', 'c2'],
      matchType: 'career',
    });
  });

  it('falls back to eight all-careers items instead of returning an empty recommendation', () => {
    const items = Array.from({ length: 10 }, (_, index) => item(`all-${index}`, ['behavioral', 'situational', 'role-specific', 'self-check'][index % 4], ['all-careers']));

    const result = buildInterviewRecommendations(items, 'sustainability-coordinator');

    expect(result.itemIds).toHaveLength(8);
    expect(result.matchType).toBe('all-careers');
  });

  it('returns every eligible fallback item when only six are available', () => {
    const items = Array.from({ length: 6 }, (_, index) => item(`all-${index}`, 'behavioral', ['all-careers']));
    expect(buildInterviewRecommendations(items, 'unknown')).toEqual({
      itemIds: items.map((value) => value.id),
      matchType: 'all-careers',
    });
  });
});
