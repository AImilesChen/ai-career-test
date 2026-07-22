'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  CONSENT_CHANGE_EVENT,
  CONSENT_OPEN_EVENT,
  CONSENT_STORAGE_KEY,
  defaultConsent,
  parseConsent,
  serializeConsent,
  type ConsentState,
} from '@/lib/consent';

function restorePageFocus(invoker?: HTMLElement | null) {
  document.body.style.overflow = '';
  const preferred = document.querySelector<HTMLElement>('[data-consent-focus]:not([disabled])');
  const fallback = document.querySelector<HTMLElement>('main button:not([disabled]), main a[href]');
  (invoker?.isConnected ? invoker : preferred || fallback)?.focus();
}

export function ConsentBanner() {
  const [consent, setConsent] = useState<ConsentState | null>(null);
  const [managing, setManaging] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const manageHeadingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const invokerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const saved = parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY));
    setConsent(saved);
    setAnalytics(saved.analytics);

    function reopen() {
      const current = parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY));
      invokerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setAnalytics(current.analytics);
      setManaging(false);
      setConsent({ ...current, decided: false });
    }

    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  const open = Boolean(consent && !consent.decided);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    (managing ? manageHeadingRef.current : headingRef.current)?.focus();
    return () => {
      document.body.style.overflow = '';
    };
  }, [managing, open]);

  function save(value: ConsentState) {
    localStorage.setItem(CONSENT_STORAGE_KEY, serializeConsent(value));
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: value }));
    restorePageFocus(invokerRef.current);
    invokerRef.current = null;
    setConsent(value);
    setManaging(false);
  }

  function reject() {
    save({ ...defaultConsent(), decided: true });
  }

  function dismissWithoutChangingChoice() {
    const saved = parseConsent(localStorage.getItem(CONSENT_STORAGE_KEY));
    if (!saved.decided) {
      reject();
      return;
    }
    restorePageFocus(invokerRef.current);
    invokerRef.current = null;
    setConsent(saved);
    setManaging(false);
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      dismissWithoutChangingChoice();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])') || [],
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (!active || !focusable.includes(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;

  return (
    <>
      <div className="consent-overlay" aria-hidden="true" />
      <aside
        ref={dialogRef}
        className="consent-card panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={managing ? 'consent-manage-title' : 'consent-title'}
        onKeyDown={handleDialogKeyDown}
      >
        {!managing && (
          <>
            <button className="consent-close" aria-label="Close cookie choices" onClick={reject}>×</button>
            <p className="eyebrow">Your privacy choices</p>
            <h2 id="consent-title" ref={headingRef} tabIndex={-1}>We value your privacy</h2>
            <p className="muted">
              Essential storage keeps the experience working. Optional analytics runs only after you agree.
            </p>
            <div className="consent-actions">
              <button className="btn btn-primary" onClick={() => save({ analytics: true, decided: true })}>
                Accept all
              </button>
              <button className="btn btn-secondary" onClick={() => setManaging(true)}>
                Manage choices
              </button>
              <button className="btn btn-quiet" onClick={reject}>
                Reject non-essential
              </button>
            </div>
            <Link href="/cookie-policy">Read the Cookie Policy</Link>
          </>
        )}
        {managing && (
          <div className="consent-preferences">
            <button className="consent-back" aria-label="Back to cookie choices" onClick={() => setManaging(false)}>←</button>
            <h2 id="consent-manage-title" ref={manageHeadingRef} tabIndex={-1}>Manage Preferences</h2>
            <label>
              <input type="checkbox" checked disabled /> Essential cookies <span>Always on</span>
            </label>
            <label>
              <input
                type="checkbox"
                aria-label="Optional analytics"
                checked={analytics}
                onChange={(event) => setAnalytics(event.target.checked)}
              />
              Optional analytics
            </label>
            <button className="btn btn-primary" onClick={() => save({ analytics, decided: true })}>
              Save
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
