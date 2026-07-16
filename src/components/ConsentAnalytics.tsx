'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackCareerEvent } from '@/lib/analytics';
import { CONSENT_CHANGE_EVENT, CONSENT_STORAGE_KEY, parseConsent, type ConsentState } from '@/lib/consent';

const plausibleSrc = process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL || 'https://plausible.io/js/script.js';

export function ConsentAnalytics() {
  const [enabled, setEnabled] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setEnabled(parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY)).analytics);
    const update = (event: Event) => setEnabled((event as CustomEvent<ConsentState>).detail.analytics);
    window.addEventListener(CONSENT_CHANGE_EVENT, update);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, update);
  }, []);

  useEffect(() => {
    if (enabled) trackCareerEvent('page_view', { page_path: pathname });
  }, [enabled, pathname]);

  if (!enabled) return null;

  return (
    <>
      <Script id="plausible-consented" strategy="afterInteractive">{`
        window.plausible = window.plausible || function(){(window.plausible.q = window.plausible.q || []).push(arguments)};
      `}</Script>
      <Script src={plausibleSrc} data-domain="aicareertest.work" strategy="afterInteractive" />
    </>
  );
}
