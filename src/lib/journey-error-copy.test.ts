import { describe, expect, it } from 'vitest';
import { journeyErrorMessage } from './journey-error-copy';

describe('journeyErrorMessage', () => {
  it('turns entitlement and plan codes into user-facing guidance', () => {
    expect(journeyErrorMessage({ code: 'FEATURE_NOT_INCLUDED', message: 'FEATURE_NOT_INCLUDED' }, 'Feature unavailable.'))
      .toBe('This feature is not included with your current purchase.');
    expect(journeyErrorMessage({ code: 'ACTIVE_PLAN_REQUIRED', message: 'ACTIVE_PLAN_REQUIRED' }, 'Feature unavailable.'))
      .toBe('Start or resume a 30-day or 90-day Career Growth plan to use this feature.');
  });

  it('never exposes raw internal codes when no explicit mapping exists', () => {
    expect(journeyErrorMessage({ code: 'REQUEST_FAILED', message: 'INTERNAL_STATE_MISMATCH' }, 'The request could not be completed.'))
      .toBe('The request could not be completed.');
  });

  it('preserves already useful user-facing messages', () => {
    expect(journeyErrorMessage({ code: 'REQUEST_FAILED', message: 'Enter a valid role before continuing.' }, 'The request could not be completed.'))
      .toBe('Enter a valid role before continuing.');
  });
});
