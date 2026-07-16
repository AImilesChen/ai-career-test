import { CONSENT_STORAGE_KEY, parseConsent } from './consent';

export type CareerAnalyticsEvent =
  | 'page_view'
  | 'test_start'
  | 'test_complete'
  | 'pricing_view'
  | 'checkout_start'
  | 'purchase_confirmed'
  | 'report_ready'
  | 'report_download';

type EventProperties = Record<string, string | number | boolean | undefined>;
type PlausibleFunction = ((event: string, options?: { props?: EventProperties }) => void) & {
  q?: Array<[string, { props?: EventProperties }?]>;
};
type AnalyticsWindow = Window & {
  plausible?: PlausibleFunction;
};

export function analyticsAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  return parseConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY)).analytics;
}

export function trackCareerEvent(event: CareerAnalyticsEvent, properties: EventProperties = {}): boolean {
  if (!analyticsAllowed()) return false;
  const analyticsWindow = window as AnalyticsWindow;
  if (!analyticsWindow.plausible) {
    const plausible = ((queuedEvent: string, options?: { props?: EventProperties }) => {
      plausible.q = plausible.q || [];
      plausible.q.push([queuedEvent, options]);
    }) as PlausibleFunction;
    analyticsWindow.plausible = plausible;
  }
  analyticsWindow.plausible(event, { props: properties });
  return true;
}
