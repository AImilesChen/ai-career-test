import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsEvent } from './AnalyticsEvent';
import { CONSENT_CHANGE_EVENT, CONSENT_STORAGE_KEY } from '@/lib/consent';

describe('AnalyticsEvent', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as Window & { plausible?: unknown }).plausible;
  });

  it('replays the page event once when analytics consent is granted after mount', async () => {
    const plausible = vi.fn();
    (window as Window & { plausible?: typeof plausible }).plausible = plausible;
    render(<AnalyticsEvent name="pricing_view" />);
    expect(plausible).not.toHaveBeenCalled();

    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, {
      detail: { analytics: true, decided: true },
    }));

    await waitFor(() => expect(plausible).toHaveBeenCalledOnce());
    expect(plausible).toHaveBeenCalledWith('pricing_view', { props: {} });
  });
});
