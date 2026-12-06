import { getEnv } from '../../config/env.js';
import { callGeminiProvider } from './providers/gemini.provider.js';
import { callMockProvider } from './providers/mock.provider.js';
import { callOpenAiProvider } from './providers/openai.provider.js';

/**
 * Reports non-secret LLM provider configuration and readiness status.
 */
export function getAiProviderStatus() {
  const env = getEnv();
  const { provider, model, apiKey, baseUrl, maxTokens, temperature, timeoutMs } = env.ai;

  if (provider === 'mock') {
    return {
      configured: true,
      status: 'MOCK_MODE',
      provider: 'mock',
      model: 'mock-deterministic-copilot',
      isSimulated: true,
      supportsStreaming: true,
      supportsToolCalling: true,
      maxTokens,
      temperature,
      timeoutMs,
    };
  }

  if (provider === 'unconfigured' || !apiKey) {
    return {
      configured: false,
      status: 'CONFIGURATION_REQUIRED',
      provider,
      model,
      isSimulated: false,
      supportsStreaming: provider === 'openai' || provider === 'openai_compatible',
      supportsToolCalling: true,
      reason:
        provider === 'unconfigured'
          ? 'AI_PROVIDER is unconfigured. Set AI_PROVIDER and AI_API_KEY in backend environment variables.'
          : `AI_API_KEY is missing for provider "${provider}".`,
    };
  }

  return {
    configured: true,
    status: 'READY',
    provider,
    model,
    baseUrl: baseUrl || null,
    isSimulated: false,
    supportsStreaming: provider === 'openai' || provider === 'openai_compatible',
    supportsToolCalling: true,
    maxTokens,
    temperature,
    timeoutMs,
  };
}

/**
 * Dispatches chat completion to the configured LLM provider adapter.
 */
export async function invokeLlmProvider({
  messages,
  tools,
  contextMetadata = {},
  stream = false,
  onChunk = null,
}) {
  const env = getEnv();
  const status = getAiProviderStatus();

  if (!status.configured) {
    const err = new Error(
      status.reason || 'AI Travel Copilot requires LLM provider credentials to operate.'
    );
    err.code = 'AI_PROVIDER_NOT_CONFIGURED';
    err.status = 503;
    throw err;
  }

  const { provider, model, apiKey, baseUrl, maxTokens, temperature, timeoutMs } = env.ai;

  if (provider === 'mock') {
    return callMockProvider({ messages, tools, contextMetadata, onChunk });
  }

  if (provider === 'openai' || provider === 'openai_compatible') {
    return callOpenAiProvider({
      apiKey,
      baseUrl,
      model,
      maxTokens,
      temperature,
      timeoutMs,
      messages,
      tools,
      stream,
      onChunk,
    });
  }

  if (provider === 'gemini') {
    return callGeminiProvider({
      apiKey,
      baseUrl,
      model,
      maxTokens,
      temperature,
      timeoutMs,
      messages,
      tools,
      onChunk,
    });
  }

  const err = new Error(`Unsupported AI provider "${provider}".`);
  err.code = 'AI_PROVIDER_UNSUPPORTED';
  err.status = 500;
  throw err;
}
