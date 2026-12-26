export type ReportProviderEnvironment = {
  DEEPSEEK_API_KEY?: unknown;
  DEEPSEEK_BASE_URL?: unknown;
  DEEPSEEK_MODEL?: unknown;
};

export type ReportProviderConfig = {
  apiKey: string;
  apiBase: string;
  model: string;
};

export type ReportProviderValidation =
  | { ok: true; config: ReportProviderConfig }
  | { ok: false; field: keyof ReportProviderEnvironment; error: string };

const APPROVED_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
const APPROVED_DEEPSEEK_MODEL = 'deepseek-v4-pro';

export function validateReportProviderConfig(environment: ReportProviderEnvironment): ReportProviderValidation {
  if (typeof environment.DEEPSEEK_API_KEY !== 'string') {
    return { ok: false, field: 'DEEPSEEK_API_KEY', error: 'deepseek_not_configured' };
  }
  const apiKey = environment.DEEPSEEK_API_KEY.trim();
  if (!apiKey) return { ok: false, field: 'DEEPSEEK_API_KEY', error: 'deepseek_not_configured' };

  if (environment.DEEPSEEK_BASE_URL !== undefined && typeof environment.DEEPSEEK_BASE_URL !== 'string') {
    return { ok: false, field: 'DEEPSEEK_BASE_URL', error: 'deepseek_base_url_not_approved' };
  }
  const apiBase = ((environment.DEEPSEEK_BASE_URL as string | undefined)?.trim() || APPROVED_DEEPSEEK_BASE_URL).replace(/\/$/, '');
  if (apiBase !== APPROVED_DEEPSEEK_BASE_URL) {
    return { ok: false, field: 'DEEPSEEK_BASE_URL', error: 'deepseek_base_url_not_approved' };
  }

  if (environment.DEEPSEEK_MODEL !== undefined && typeof environment.DEEPSEEK_MODEL !== 'string') {
    return { ok: false, field: 'DEEPSEEK_MODEL', error: 'deepseek_model_not_approved' };
  }
  const model = (environment.DEEPSEEK_MODEL as string | undefined)?.trim() || APPROVED_DEEPSEEK_MODEL;
  if (model !== APPROVED_DEEPSEEK_MODEL) {
    return { ok: false, field: 'DEEPSEEK_MODEL', error: 'deepseek_model_not_approved' };
  }

  return { ok: true, config: { apiKey, apiBase, model } };
}

export function resolveReportProviderConfig(environment: ReportProviderEnvironment): ReportProviderConfig {
  if ('CAREER_PRO_SANDBOX' in environment && environment.CAREER_PRO_SANDBOX==='1') throw Error('sandbox_model_disabled');
  const validation = validateReportProviderConfig(environment);
  if (!validation.ok) throw new Error(validation.error);
  return validation.config;
}

export function buildDeepSeekChatRequest(model: string, prompt: string) {
  return {
    model,
    messages: [
      { role: 'system', content: 'Be concise. Follow the exact section and sentence counts.' },
      { role: 'user', content: prompt },
    ],
    max_tokens: 1200,
    temperature: 0.3,
    thinking: { type: 'disabled' as const },
  };
}

// Report-only contract. Resume tailoring keeps its existing request shape and budget.
export function buildCareerReportRequest(model: string, prompt: string) {
  return {
    model,
    messages: [
      { role: 'system', content: 'Write a complete English career guide in JSON. Follow the evidence boundaries and required fields precisely.' },
      { role: 'user', content: prompt },
    ],
    max_tokens: 6800,
    temperature: 0.3,
    thinking: { type: 'disabled' as const },
    response_format: { type: 'json_object' as const },
  };
}
