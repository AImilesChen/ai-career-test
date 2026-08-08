'use client';

import { useEffect, useRef } from 'react';
import { trackCareerEvent } from '@/lib/analytics';

export function ContentAnalytics({ contentType }: { contentType: 'career' | 'interview' | 'resume_template' | 'ats_guide' | 'career_test_guide' }) {
  const reached = useRef(new Set<number>());

  useEffect(() => {
    reached.current.clear();
    trackCareerEvent('content_view', { content_type: contentType });
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      if (total <= 0) return;
      const depth = Math.round((window.scrollY / total) * 100);
      for (const threshold of [50, 90]) {
        if (depth >= threshold && !reached.current.has(threshold)) {
          reached.current.add(threshold);
          trackCareerEvent('content_engaged', { content_type: contentType, depth: threshold });
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [contentType]);

  return null;
}
