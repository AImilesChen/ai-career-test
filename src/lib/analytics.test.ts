import { beforeEach, describe, expect, it } from 'vitest';
import { CONSENT_STORAGE_KEY } from './consent';
import {
  ANALYTICS_TRAFFIC_KEY,
  analyticsTrafficType,
  sanitizeAnalyticsProperties,
  trackCareerEvent,
} from './analytics';

describe('consent-gated analytics events', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as Window & { dataLayer?: unknown[] }).dataLayer;
    delete (window as Window & { plausible?: unknown }).plausible;
  });

  it('drops events before a consent decision', () => {
    expect(trackCareerEvent('test_start')).toBe(false);
    expect((window as Window & { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
  });

  it('queues stable event names after analytics consent', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    expect(trackCareerEvent('report_download', { plan: 'report', assessment_id: 'result-1' })).toBe(true);
    expect((window as Window & { dataLayer?: unknown[] }).dataLayer).toEqual([
      { event: 'report_download', plan: 'report', contract_version: 2, traffic_type: 'external' },
    ]);
    expect((window as Window & { plausible?: { q?: unknown[][] } }).plausible?.q).toHaveLength(1);
  });

  it('supports the four P2-Foundation funnel event families', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    expect(trackCareerEvent('navigation_click', { destination: '/careers', placement: 'desktop_header' })).toBe(true);
    expect(trackCareerEvent('content_engaged', { content_type: 'career', depth: 50 })).toBe(true);
    expect(trackCareerEvent('ats_scan_complete', { source: 'ats_checker' })).toBe(true);
    expect(trackCareerEvent('checkout_start', { plan: 'resume' })).toBe(true);
  });

  it('drops sensitive and unknown properties before dispatch', () => {
    expect(sanitizeAnalyticsProperties({
      content_type: 'career',
      assessment_id: 'private-result',
      email: 'person@example.com',
      answer: 'private answer',
      depth: 50,
    })).toEqual({ content_type: 'career', depth: 50 });
  });

  it('marks configured QA traffic for default dashboard exclusion', () => {
    localStorage.setItem(ANALYTICS_TRAFFIC_KEY, 'internal');
    expect(analyticsTrafficType()).toBe('internal');
    localStorage.removeItem(ANALYTICS_TRAFFIC_KEY);
    expect(analyticsTrafficType()).toBe('external');
  });
});
