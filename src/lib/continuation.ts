export type PaidOption = 'report' | 'resume';
export function paidOption(input: unknown): PaidOption | undefined {
  return input === 'report' || input === 'resume' ? input : undefined;
}

export function resultPath(id: string, plan?: PaidOption) {
  return '/results/' + encodeURIComponent(id) + (plan ? '?plan=' + plan : '');
}

// Relative links are for the site's own screens only. Fully qualified URLs
// are separately checked against FRONTEND_ORIGIN by the OAuth service.
export function localTask(input: unknown): string | null {
  if (typeof input !== 'string' || !input.startsWith('/') || input.startsWith('//') ||
      /[\\\u0000-\u001f]/.test(input) || input.length > 2048) return null;
  try {
    const url = new URL(input, 'https://app.invalid');
    if (url.origin !== 'https://app.invalid' ||
      !/^\/(?:workspace|checkout|test|pricing|growth|coach|job-feed|ats-resume-checker|resume-templates|results|interview-prep|careers)(?:\/|$)/.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}

export interface HistoryItem {
  id: string;
  title: string;
  date: string;
  access: 'report' | 'resume' | 'free';
  processing: boolean;
  upgradeUntil?: string;
  coachRemaining?: number;
}
export type ResultHistory = { results: HistoryItem[]; signedIn: boolean };

export function purchaseAction(item: HistoryItem, plan: PaidOption) {
  if (item.access === 'resume' || (item.access === 'report' && plan === 'report'))
    return { label: 'Open my report', href: resultPath(item.id) + '#full-report' };
  if (item.processing)
    return { label: 'Check order status', href: '/workspace?tab=reports' };
  if (item.access === 'report' && item.upgradeUntil)
    return { label: 'Review $10 upgrade', href: '/workspace?tab=reports#purchase-' + encodeURIComponent(item.id) };
  return null;
}
