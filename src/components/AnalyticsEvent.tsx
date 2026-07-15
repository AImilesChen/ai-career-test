'use client';

import { useEffect } from 'react';
import { trackCareerEvent, type CareerAnalyticsEvent } from '@/lib/analytics';

export function AnalyticsEvent({ name }: { name: CareerAnalyticsEvent }) {
  useEffect(() => {
    trackCareerEvent(name);
  }, [name]);
  return null;
}
