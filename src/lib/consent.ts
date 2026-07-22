export type ConsentState = { analytics: boolean; decided: boolean };

export const CONSENT_STORAGE_KEY = 'ai-career-test-consent-v1';
export const CONSENT_CHANGE_EVENT = 'career-consent-change';
export const CONSENT_OPEN_EVENT = 'career-consent-open';

export function defaultConsent(): ConsentState {
  return { analytics: false, decided: false };
}

export function parseConsent(raw: string | null): ConsentState {
  if (!raw) return defaultConsent();
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as ConsentState).analytics === 'boolean' &&
      (value as ConsentState).decided === true
    ) {
      return { analytics: (value as ConsentState).analytics, decided: true };
    }
  } catch {
    // Invalid browser storage is treated as no decision.
  }
  return defaultConsent();
}

export function serializeConsent(value: ConsentState): string {
  return JSON.stringify({ analytics: value.analytics, decided: value.decided });
}
