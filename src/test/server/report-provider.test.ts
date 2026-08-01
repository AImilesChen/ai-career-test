import { describe, expect, it } from 'vitest';
import { resolveReportProviderConfig } from '@/lib/server/report-provider';

describe('OpenRouter report provider contract', () => {
  it('uses only the OPENROUTER contract with an OpenAI downstream model', () => {
    expect(resolveReportProviderConfig({
      OPENROUTER_API_KEY: 'router-key',
      OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1/',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini',
      OPENAI_API_KEY: 'legacy-key',
      OPENAI_BASE_URL: 'https://api.openai.com/v1',
      OPENAI_MODEL: 'gpt-4o-mini',
    } as unknown as Parameters<typeof resolveReportProviderConfig>[0])).toEqual({
      apiKey: 'router-key',
      apiBase: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4o-mini',
    });
  });

  it('fails closed when only legacy OPENAI variables are present', () => {
    expect(() => resolveReportProviderConfig({
      OPENAI_API_KEY: 'legacy-key',
      OPENAI_BASE_URL: 'https://api.openai.com/v1',
      OPENAI_MODEL: 'gpt-4o-mini',
    } as unknown as Parameters<typeof resolveReportProviderConfig>[0])).toThrow('openrouter_not_configured');
  });

  it('rejects whitespace-only keys and empty OpenAI model identifiers', () => {
    expect(() => resolveReportProviderConfig({ OPENROUTER_API_KEY: '   ' }))
      .toThrow('openrouter_not_configured');
    expect(() => resolveReportProviderConfig({
      OPENROUTER_API_KEY: 'router-key',
      OPENROUTER_MODEL: 'openai/',
    })).toThrow('openrouter_model_not_approved');
  });

  it.each([
    ['deepseek/deepseek-chat', 'openrouter_model_not_approved'],
    ['anthropic/claude-sonnet-4', 'openrouter_model_not_approved'],
    ['gpt-4o-mini', 'openrouter_model_not_approved'],
  ])('rejects non-OpenAI downstream model %s', (model, error) => {
    expect(() => resolveReportProviderConfig({
      OPENROUTER_API_KEY: 'router-key',
      OPENROUTER_MODEL: model,
    })).toThrow(error);
  });

  it('rejects direct OpenAI and arbitrary provider base URLs', () => {
    expect(() => resolveReportProviderConfig({
      OPENROUTER_API_KEY: 'router-key',
      OPENROUTER_BASE_URL: 'https://api.openai.com/v1',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini',
    })).toThrow('openrouter_base_url_not_approved');
  });
});
