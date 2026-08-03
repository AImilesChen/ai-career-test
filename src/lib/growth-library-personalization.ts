export type PersonalizableInterviewItem = {
  id: string;
  type: string;
  careerTags: string[];
};

export type InterviewRecommendation = {
  itemIds: string[];
  matchType: 'career' | 'all-careers';
};

const RECOMMENDATION_LIMIT = 8;

function normalizeTag(value: string): string {
  return value.normalize('NFKD').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function balancedIds(items: PersonalizableInterviewItem[]): string[] {
  const groups = new Map<string, PersonalizableInterviewItem[]>();
  for (const item of items) {
    const group = groups.get(item.type) || [];
    group.push(item);
    groups.set(item.type, group);
  }
  const orderedGroups = [...groups.values()];
  const result: string[] = [];
  for (let index = 0; result.length < RECOMMENDATION_LIMIT; index += 1) {
    let added = false;
    for (const group of orderedGroups) {
      const item = group[index];
      if (!item) continue;
      result.push(item.id);
      added = true;
      if (result.length === RECOMMENDATION_LIMIT) break;
    }
    if (!added) break;
  }
  return result;
}

export function buildInterviewRecommendations(
  items: PersonalizableInterviewItem[],
  careerDirectionId: string,
): InterviewRecommendation {
  const direction = normalizeTag(careerDirectionId);
  const exact = direction
    ? items.filter((item) => item.careerTags.some((tag) => normalizeTag(tag) === direction))
    : [];
  const fallback = items.filter((item) => item.careerTags.some((tag) => normalizeTag(tag) === 'all-careers'));
  const candidates = exact.length >= 6 ? exact : fallback.length ? fallback : items;
  return {
    itemIds: balancedIds(candidates),
    matchType: exact.length >= 6 ? 'career' : 'all-careers',
  };
}
