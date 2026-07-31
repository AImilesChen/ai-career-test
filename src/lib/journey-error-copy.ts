type JourneyUiError = { code?: string; message?: string };

const JOURNEY_ERROR_COPY: Record<string, string> = {
  FEATURE_DISABLED: 'This feature is temporarily unavailable.',
  CONTENT_NOT_READY: 'Reviewed content is not ready yet.',
  FEATURE_NOT_INCLUDED: 'This feature is not included with your current purchase.',
  ACTIVE_PLAN_REQUIRED: 'Start or resume a 30-day or 90-day Career Growth plan to use this feature.',
  RESOURCE_NOT_FOUND: 'This private item could not be found.',
};

const INTERNAL_CODE = /^[A-Z][A-Z0-9_]+$/;

export function journeyErrorMessage(error: JourneyUiError, fallback: string): string {
  const mapped = error.code ? JOURNEY_ERROR_COPY[error.code] : undefined;
  if (mapped) return mapped;
  const message = error.message?.trim();
  if (!message || INTERNAL_CODE.test(message)) return fallback;
  return message;
}
