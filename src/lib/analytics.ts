import { CONSENT_STORAGE_KEY, parseConsent } from './consent';

export type CareerAnalyticsEvent =
  | 'page_view'
  | 'navigation_click'
  | 'free_resource_click'
  | 'content_view'
  | 'content_engaged'
  | 'content_cta_click'
  | 'test_start'
  | 'test_complete'
  | 'ats_scan_start'
  | 'ats_scan_complete'
  | 'auth_start'
  | 'auth_complete'
  | 'pricing_view'
  | 'pricing_cta_click'
  | 'checkout_start'
  | 'checkout_return'
  | 'report_ready'
  | 'report_download';

export type AnalyticsProperties = Record<string, string | number | boolean | undefined>;
export const ANALYTICS_TRAFFIC_KEY = 'ai-career-test-traffic';

const allowedProperties = new Set([
  'page_path',
  'destination',
  'placement',
  'content_type',
  'depth',
  'source',
  'plan',
  'state',
  'access',
  'outcome',
  'step',
]);

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  plausible?: ((event: string, options?: { props?: AnalyticsProperties }) => void) & { q?: unknown[][] };
};

function normalizePublicPath(value: string): string {
  const path = value.split(/[?#]/, 1)[0] || '/';
  if (path.startsWith('/growth/plans/')) return '/growth/plans/:id';
  if (path.startsWith('/workspace/')) return path.replace(/^((?:\/workspace\/)[^/]+)\/(?!new$)[^/]+.*$/, '$1/:id');
  if (path.startsWith('/growth/share/')) return '/growth/share/:token';
  if (path.startsWith('/results/')) return '/results/:id';
  if (path.startsWith('/report/') && path !== '/report/sample') return '/report/:id';
  if (path.startsWith('/ats-resume-checker/scan/')) {
    return path.includes('/versions/')
      ? '/ats-resume-checker/scan/:id/versions/:id'
      : path.endsWith('/tailor')
        ? '/ats-resume-checker/scan/:id/tailor'
        : '/ats-resume-checker/scan/:id';
  }
  return path.slice(0, 160);
}

export function sanitizeAnalyticsProperties(properties: AnalyticsProperties = {}): AnalyticsProperties {
  const safe: AnalyticsProperties = {};
  for (const [key, raw] of Object.entries(properties)) {
    if (!allowedProperties.has(key) || raw === undefined) continue;
    if (typeof raw === 'number') {
      if (Number.isFinite(raw)) safe[key] = raw;
      continue;
    }
    if (typeof raw === 'boolean') {
      safe[key] = raw;
      continue;
    }
    const value = key === 'page_path' || key === 'destination'
      ? normalizePublicPath(raw)
      : raw.slice(0, 80);
    if (value) safe[key] = value;
  }
  return safe;
}

export function analyticsAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  return parseConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY)).analytics;
}

export function analyticsTrafficType(): 'internal' | 'external' {
  if (typeof window === 'undefined') return 'external';
  return window.localStorage.getItem(ANALYTICS_TRAFFIC_KEY) === 'internal' ? 'internal' : 'external';
}

export function trackCareerEvent(event: CareerAnalyticsEvent, properties: AnalyticsProperties = {}): boolean {
  if (!analyticsAllowed()) return false;
  const analyticsWindow = window as AnalyticsWindow;
  const safe = { ...sanitizeAnalyticsProperties(properties), contract_version: 2, traffic_type: analyticsTrafficType() };
  analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
  analyticsWindow.dataLayer.push({ event, ...safe });
  analyticsWindow.gtag?.('event', event, safe);
  let plausible = analyticsWindow.plausible;
  if (!plausible) {
    const queue: unknown[][] = [];
    plausible = ((...args: unknown[]) => {
      queue.push(args);
    }) as NonNullable<AnalyticsWindow['plausible']>;
    plausible.q = queue;
    analyticsWindow.plausible = plausible;
  }
  plausible(event, { props: safe });
  return true;
}
