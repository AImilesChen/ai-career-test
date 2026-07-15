import { beforeEach, describe, expect, it } from 'vitest';
import { CONSENT_STORAGE_KEY } from './consent';
import { trackCareerEvent } from './analytics';

describe('consent-gated analytics events', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as Window & { dataLayer?: unknown[] }).dataLayer;
  });

  it('drops events before a consent decision', () => {
    expect(trackCareerEvent('test_start')).toBe(false);
    expect((window as Window & { dataLayer?: unknown[] }).dataLayer).toBeUndefined();
  });

  it('queues stable event names after analytics consent', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    expect(trackCareerEvent('report_download', { assessment_id: 'result-1' })).toBe(true);
    expect((window as Window & { dataLayer?: unknown[] }).dataLayer).toEqual([
      { event: 'report_download', assessment_id: 'result-1' },
    ]);
  });
});
