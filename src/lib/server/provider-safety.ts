import occupations from '../occupation-index.json';

const CAREER_TITLE_TO_ID = new Map<string, string>([
  ['Data Analyst', 'data-analyst'],
  ['Research Analyst', 'research-analyst'],
  ['Product Designer', 'product-designer'],
  ['UX Researcher', 'ux-researcher'],
  ['Project Manager', 'project-manager'],
  ['Learning & Development Specialist', 'learning-development-specialist'],
  ['Operations Analyst', 'operations-analyst'],
  ['AI Enablement Coordinator', 'ai-enablement-coordinator'],
  ['Community Program Manager', 'community-program-manager'],
  ['Sustainability Coordinator', 'sustainability-coordinator'],
]);

// Only built-in occupational titles may be converted to provider-facing slugs.
for (const {title, code} of occupations) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  CAREER_TITLE_TO_ID.set(title, slug + '-' + code.replace(/[^0-9]/g, ''));
}
const CANONICAL_CAREER_IDS = new Set(CAREER_TITLE_TO_ID.values());
const DIMENSION_BUCKET_PATTERN = /^(interests|personality|values|skills):(low|mid|high)$/;

export function canonicalCareerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const fromTitle = CAREER_TITLE_TO_ID.get(value);
  if (fromTitle) return fromTitle;
  return CANONICAL_CAREER_IDS.has(value) ? value : null;
}

export function isProviderSafeDimensionBucket(value: unknown): value is string {
  return typeof value === 'string' && DIMENSION_BUCKET_PATTERN.test(value);
}
