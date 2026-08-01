import { describe, expect, it } from 'vitest';
import {
  buildDeepSeekChatRequest,
  resolveReportProviderConfig,
} from '@/lib/server/report-provider';

describe('DeepSeek direct report provider contract', () => {
  it('uses only the official DeepSeek API and exact approved model', () => {
    expect(resolveReportProviderConfig({
      DEEPSEEK_API_KEY: 'deepseek-key',
      DEEPSEEK_BASE_URL: 'https://api.deepseek.com/',
      DEEPSEEK_MODEL: 'deepseek-v4-pro',
      OPENROUTER_API_KEY: 'legacy-router-key',
      OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini',
      OPENAI_API_KEY: 'legacy-openai-key',
    } as unknown as Parameters<typeof resolveReportProviderConfig>[0])).toEqual({
      apiKey: 'deepseek-key',
      apiBase: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    });
  });

  it('fails closed when only OpenRouter or OpenAI variables are present', () => {
    expect(() => resolveReportProviderConfig({
      OPENROUTER_API_KEY: 'legacy-router-key',
      OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini',
    } as unknown as Parameters<typeof resolveReportProviderConfig>[0])).toThrow('deepseek_not_configured');
    expect(() => resolveReportProviderConfig({
      OPENAI_API_KEY: 'legacy-openai-key',
    } as unknown as Parameters<typeof resolveReportProviderConfig>[0])).toThrow('deepseek_not_configured');
  });

  it('rejects malformed keys, arbitrary base URLs, and any other model', () => {
    expect(() => resolveReportProviderConfig({ DEEPSEEK_API_KEY: '   ' }))
      .toThrow('deepseek_not_configured');
    expect(() => resolveReportProviderConfig({
      DEEPSEEK_API_KEY: 'deepseek-key',
      DEEPSEEK_BASE_URL: 'https://openrouter.ai/api/v1',
    })).toThrow('deepseek_base_url_not_approved');
    expect(() => resolveReportProviderConfig({
      DEEPSEEK_API_KEY: 'deepseek-key',
      DEEPSEEK_MODEL: 'deepseek-chat',
    })).toThrow('deepseek_model_not_approved');
  });

  it('disables thinking explicitly and does not include fallback routing controls', () => {
    const body = buildDeepSeekChatRequest('deepseek-v4-pro', 'aggregate prompt');
    expect(body).toEqual({
      model: 'deepseek-v4-pro',
      messages: [
        { role: 'system', content: 'Be concise. Follow the exact section and sentence counts.' },
        { role: 'user', content: 'aggregate prompt' },
      ],
      max_tokens: 1200,
      temperature: 0.3,
      thinking: { type: 'disabled' },
    });
    expect(JSON.stringify(body)).not.toMatch(/openrouter|openai|fallback|provider/i);
  });
});
