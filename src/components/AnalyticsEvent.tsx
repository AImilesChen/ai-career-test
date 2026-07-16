'use client';

import { useEffect, useRef } from 'react';
import { trackCareerEvent, type CareerAnalyticsEvent } from '@/lib/analytics';
import { CONSENT_CHANGE_EVENT, type ConsentState } from '@/lib/consent';

export function AnalyticsEvent({ name }: { name: CareerAnalyticsEvent }) {
  const sent = useRef(false);

  useEffect(() => {
    const sendOnce = (event?: Event) => {
      if (sent.current) return;
      if (event && !(event as CustomEvent<ConsentState>).detail.analytics) return;
      sent.current = trackCareerEvent(name);
    };
    sendOnce();
    window.addEventListener(CONSENT_CHANGE_EVENT, sendOnce);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sendOnce);
  }, [name]);
  return null;
}
