'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CONSENT_CHANGE_EVENT,
  CONSENT_STORAGE_KEY,
  defaultConsent,
  parseConsent,
  serializeConsent,
  type ConsentState,
} from '@/lib/consent';

export function ConsentBanner() {
  const [consent, setConsent] = useState<ConsentState | null>(null);
  const [managing, setManaging] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const saved = parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY));
    setConsent(saved);
    setAnalytics(saved.analytics);
  }, []);

  function save(value: ConsentState) {
    localStorage.setItem(CONSENT_STORAGE_KEY, serializeConsent(value));
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: value }));
    setConsent(value);
    setManaging(false);
  }

  if (!consent || consent.decided) return null;

  return (
    <aside className="consent-card panel" role="dialog" aria-modal="false" aria-labelledby="consent-title">
      <p className="eyebrow">Your privacy choices</p>
      <h2 id="consent-title">Choose how this site measures visits</h2>
      <p className="muted">
        Essential storage keeps the experience working. Optional analytics runs only after you agree.
      </p>
      {managing && (
        <div className="consent-preferences">
          <label>
            <input type="checkbox" checked disabled /> Essential <span>Always on</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(event) => setAnalytics(event.target.checked)}
            />{' '}
            Analytics
          </label>
          <button className="btn btn-primary" onClick={() => save({ analytics, decided: true })}>
            Save preferences
          </button>
        </div>
      )}
      {!managing && (
        <div className="consent-actions">
          <button className="btn btn-secondary" onClick={() => save({ ...defaultConsent(), decided: true })}>
            Reject non-essential
          </button>
          <button className="btn btn-secondary" onClick={() => setManaging(true)}>
            Manage preferences
          </button>
          <button className="btn btn-primary" onClick={() => save({ analytics: true, decided: true })}>
            Accept all
          </button>
        </div>
      )}
      <Link href="/cookie-policy">Read the Cookie Policy</Link>
    </aside>
  );
}
