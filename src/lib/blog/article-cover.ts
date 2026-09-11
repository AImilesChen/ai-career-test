const curatedCovers: Record<string, string> = {
  'career-growth-for-introverts': '/images/blog/career-growth-introverts-workspace.jpg',
  'ai-career-90-day-plan': '/images/blog/90-day-career-plan-team-meeting.jpg',
  'should-you-accept-a-promotion-without-a-raise': '/images/blog/promotion-without-pay-raise-conversation.jpg',
};

export function getArticleCover(slug: string, fallback: string) {
  return curatedCovers[slug] || fallback;
}

export function getArticleCoverUrl(slug: string, fallback: string) {
  const image = getArticleCover(slug, fallback);
  return image.startsWith('/') ? `https://aicareertest.work${image}` : image;
}
