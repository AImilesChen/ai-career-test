export type ReportProviderEnvironment = {
  OPENROUTER_API_KEY?: unknown;
  OPENROUTER_BASE_URL?: unknown;
  OPENROUTER_MODEL?: unknown;
};

export type ReportProviderConfig = {
  apiKey: string;
  apiBase: string;
  model: string;
};

export type ReportProviderValidation =
  | { ok: true; config: ReportProviderConfig }
  | { ok: false; field: keyof ReportProviderEnvironment; error: string };

const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-4o-mini';

export function validateReportProviderConfig(environment: ReportProviderEnvironment): ReportProviderValidation {
  if (typeof environment.OPENROUTER_API_KEY !== 'string') {
    return { ok: false, field: 'OPENROUTER_API_KEY', error: 'openrouter_not_configured' };
  }
  const apiKey = environment.OPENROUTER_API_KEY.trim();
  if (!apiKey) return { ok: false, field: 'OPENROUTER_API_KEY', error: 'openrouter_not_configured' };

  if (environment.OPENROUTER_BASE_URL !== undefined && typeof environment.OPENROUTER_BASE_URL !== 'string') {
    return { ok: false, field: 'OPENROUTER_BASE_URL', error: 'openrouter_base_url_not_approved' };
  }
  const apiBase = ((environment.OPENROUTER_BASE_URL as string | undefined)?.trim() || DEFAULT_OPENROUTER_BASE_URL).replace(/\/$/, '');
  if (apiBase !== DEFAULT_OPENROUTER_BASE_URL) {
    return { ok: false, field: 'OPENROUTER_BASE_URL', error: 'openrouter_base_url_not_approved' };
  }

  if (environment.OPENROUTER_MODEL !== undefined && typeof environment.OPENROUTER_MODEL !== 'string') {
    return { ok: false, field: 'OPENROUTER_MODEL', error: 'openrouter_model_not_approved' };
  }
  const model = (environment.OPENROUTER_MODEL as string | undefined)?.trim() || DEFAULT_OPENROUTER_MODEL;
  if (!/^openai\/[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(model)) {
    return { ok: false, field: 'OPENROUTER_MODEL', error: 'openrouter_model_not_approved' };
  }

  return { ok: true, config: { apiKey, apiBase, model } };
}

export function resolveReportProviderConfig(environment: ReportProviderEnvironment): ReportProviderConfig {
  const validation = validateReportProviderConfig(environment);
  if (!validation.ok) throw new Error(validation.error);
  return validation.config;
}
