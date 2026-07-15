import { CONSENT_STORAGE_KEY, parseConsent } from './consent';

export type CareerAnalyticsEvent =
  | 'page_view'
  | 'test_start'
  | 'test_complete'
  | 'pricing_view'
  | 'checkout_start'
  | 'report_ready'
  | 'report_download';

type EventProperties = Record<string, string | number | boolean | undefined>;
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  plausible?: (event: string, options?: { props?: EventProperties }) => void;
};

export function analyticsAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  return parseConsent(window.localStorage.getItem(CONSENT_STORAGE_KEY)).analytics;
}

export function trackCareerEvent(event: CareerAnalyticsEvent, properties: EventProperties = {}): boolean {
  if (!analyticsAllowed()) return false;
  const analyticsWindow = window as AnalyticsWindow;
  analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
  analyticsWindow.dataLayer.push({ event, ...properties });
  analyticsWindow.gtag?.('event', event, properties);
  analyticsWindow.plausible?.(event, { props: properties });
  return true;
}
