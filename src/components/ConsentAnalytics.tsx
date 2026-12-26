'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackCareerEvent } from '@/lib/analytics';
import { CONSENT_CHANGE_EVENT, CONSENT_STORAGE_KEY, parseConsent, type ConsentState } from '@/lib/consent';

const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const clarityId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
const plausibleSrc = process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL || 'https://plausible.io/js/script.js';

export function ConsentAnalytics() {
  const [enabled, setEnabled] = useState(false);
  const pathname = usePathname();
  const isBearerShareRoute = pathname.startsWith('/growth/share/') || pathname.startsWith('/results/');

  useEffect(() => {
    const apply = (analytics: boolean) => {
      if (analytics) localStorage.removeItem('plausible_ignore');
      else localStorage.setItem('plausible_ignore', 'true');
      if (gaId) (window as unknown as Record<string, unknown>)[`ga-disable-${gaId}`] = !analytics;
      setEnabled(analytics);
    };
    apply(parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY)).analytics);
    const update = (event: Event) => apply((event as CustomEvent<ConsentState>).detail.analytics);
    window.addEventListener(CONSENT_CHANGE_EVENT, update);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, update);
  }, []);

  useEffect(() => {
    if (enabled && !isBearerShareRoute) trackCareerEvent('page_view', { page_path: pathname });
  }, [enabled, isBearerShareRoute, pathname]);

  if (!enabled || isBearerShareRoute) return null;

  return (
    <>
      <Script id="plausible-consented" strategy="afterInteractive">{`
        window.plausible = window.plausible || function(){(window.plausible.q = window.plausible.q || []).push(arguments)};
      `}</Script>
      <Script src={plausibleSrc} data-domain="aicareertest.work" strategy="afterInteractive" />
      {gaId && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
          <Script id="ga4-consented" strategy="afterInteractive">{`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${gaId}', { anonymize_ip: true });
          `}</Script>
        </>
      )}
      {clarityId && (
        <Script id="clarity-consented" strategy="afterInteractive">{`
          (function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
          t=l.createElement(r);t.async=1;t.src='https://www.clarity.ms/tag/'+i;
          y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
          })(window,document,'clarity','script','${clarityId}');
        `}</Script>
      )}
    </>
  );
}
