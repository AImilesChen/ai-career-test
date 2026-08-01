'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { trackCareerEvent, type AnalyticsProperties, type CareerAnalyticsEvent } from '@/lib/analytics';

type Props = ComponentProps<typeof Link> & {
  analyticsEvent: CareerAnalyticsEvent;
  analyticsProperties?: AnalyticsProperties;
};

export function TrackedLink({ analyticsEvent, analyticsProperties, onClick, ...props }: Props) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        trackCareerEvent(analyticsEvent, analyticsProperties);
        onClick?.(event);
      }}
    />
  );
}
