'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackCareerEvent } from '@/lib/analytics';
import { CONSENT_CHANGE_EVENT, CONSENT_STORAGE_KEY, parseConsent, type ConsentState } from '@/lib/consent';

const plausibleSrc = process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL
  || 'https://plausible.shipsolo.io/js/pa-j64i84t5y-tq9pE5X2UQY.js';
const clarityProjectId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID || 'xocucw8f02';
const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || 'G-GL6MZVE0TV';

type AnalyticsWindow = Window & {
  dataLayer?: unknown[][];
  gtag?: (...args: unknown[]) => void;
  __aictGaInitialized?: boolean;
};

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
    if (!enabled) return;

    trackCareerEvent('page_view', { page_path: pathname });
    const analyticsWindow = window as AnalyticsWindow;
    analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
    analyticsWindow.gtag = analyticsWindow.gtag || ((...args: unknown[]) => {
      analyticsWindow.dataLayer?.push(args);
    });
    if (!analyticsWindow.__aictGaInitialized) {
      analyticsWindow.gtag('js', new Date());
      analyticsWindow.gtag('config', gaMeasurementId, { send_page_view: false, anonymize_ip: true });
      analyticsWindow.__aictGaInitialized = true;
    }
    analyticsWindow.gtag('event', 'page_view', { page_path: pathname });
  }, [enabled, pathname]);

  if (!enabled) return null;

  return (
    <>
      <Script id="plausible-consented" strategy="afterInteractive">{`
        window.plausible = window.plausible || function(){(window.plausible.q = window.plausible.q || []).push(arguments)};
        window.plausible.init = window.plausible.init || function(i){window.plausible.o = i || {}};
        window.plausible.init();
      `}</Script>
      <Script id="plausible-script" src={plausibleSrc} strategy="afterInteractive" />
      <Script
        id="ga4-script"
        src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
        strategy="afterInteractive"
      />
      <Script id="clarity-consented" strategy="afterInteractive">{`
        (function(c,l,a,r,i,t,y){
          c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
          t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
          y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
        })(window, document, "clarity", "script", ${JSON.stringify(clarityProjectId)});
      `}</Script>
    </>
  );
}
