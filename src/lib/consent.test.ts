import { describe, expect, it } from 'vitest';
import { defaultConsent, parseConsent, serializeConsent } from './consent';

describe('analytics consent', () => {
  it('defaults to no non-essential analytics before a choice', () => {
    expect(defaultConsent()).toEqual({ analytics: false, decided: false });
  });

  it('parses accepted and rejected choices', () => {
    expect(parseConsent('{"analytics":true,"decided":true}')).toEqual({ analytics: true, decided: true });
    expect(parseConsent('{"analytics":false,"decided":true}')).toEqual({ analytics: false, decided: true });
  });

  it('falls back safely for malformed or incomplete storage', () => {
    expect(parseConsent('not-json')).toEqual(defaultConsent());
    expect(parseConsent('{"analytics":true}')).toEqual(defaultConsent());
  });

  it('serializes only the stable consent fields', () => {
    expect(serializeConsent({ analytics: true, decided: true })).toBe('{"analytics":true,"decided":true}');
  });
});
