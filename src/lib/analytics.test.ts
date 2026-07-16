import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_STORAGE_KEY } from './consent';
import { trackCareerEvent } from './analytics';

describe('consent-gated analytics events', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as Window & { plausible?: unknown }).plausible;
  });

  it('drops events before a consent decision', () => {
    expect(trackCareerEvent('test_start')).toBe(false);
    expect((window as Window & { plausible?: unknown }).plausible).toBeUndefined();
  });

  it('queues stable event names in Plausible after analytics consent', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    const plausible = vi.fn();
    (window as Window & { plausible?: typeof plausible }).plausible = plausible;
    expect(trackCareerEvent('report_download', { assessment_id: 'result-1' })).toBe(true);
    expect(plausible).toHaveBeenCalledOnce();
    expect(plausible).toHaveBeenCalledWith('report_download', {
      props: { assessment_id: 'result-1' },
    });
  });
});
