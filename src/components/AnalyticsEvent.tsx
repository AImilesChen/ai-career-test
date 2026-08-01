'use client';

import { useEffect } from 'react';
import { trackCareerEvent, type AnalyticsProperties, type CareerAnalyticsEvent } from '@/lib/analytics';

export function AnalyticsEvent({ name, properties = {} }: { name: CareerAnalyticsEvent; properties?: AnalyticsProperties }) {
  const propertyKey = JSON.stringify(properties);
  useEffect(() => {
    trackCareerEvent(name, JSON.parse(propertyKey) as AnalyticsProperties);
  }, [name, propertyKey]);
  return null;
}
