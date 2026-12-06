import { AppError } from '../../../utils/AppError.js';

/**
 * OpenAI and OpenAI-compatible Chat Completions adapter with tool calling and SSE streaming.
 */
export async function callOpenAiProvider({
  apiKey,
  baseUrl,
  model,
  maxTokens,
  temperature,
  timeoutMs,
  messages,
  tools,
  stream = false,
  onChunk = null,
}) {
  const endpoint = `${(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 25000);

  const openAiTools = (tools || []).map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.jsonSchema,
    },
  }));

  const body = {
    model: model || 'gpt-4o-mini',
    messages,
    max_tokens: maxTokens || 2048,
    temperature: temperature ?? 0.3,
    ...(openAiTools.length > 0 ? { tools: openAiTools, tool_choice: 'auto' } : {}),
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
  };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (response.status === 429) {
      throw new AppError(429, 'AI_PROVIDER_RATE_LIMITED', 'AI provider rate limit exceeded.');
    }

    if (!response.ok) {
      throw new AppError(
        response.status >= 500 ? 502 : response.status,
        'AI_PROVIDER_ERROR',
        `AI provider failed with status ${response.status}`
      );
    }

    if (!stream) {
      const data = await response.json();
      const choice = data?.choices?.[0];
      if (!choice?.message) {
        throw new AppError(
          502,
          'AI_PROVIDER_INVALID_RESPONSE',
          'Invalid response from OpenAI provider.'
        );
      }

      const toolCalls = (choice.message.tool_calls || []).map((tc) => ({
        id: tc.id,
        name: tc.function?.name,
        arguments: safeParseJson(tc.function?.arguments),
      }));

      return {
        content: choice.message.content || '',
        toolCalls,
        usage: {
          promptTokens: data?.usage?.prompt_tokens || 0,
          completionTokens: data?.usage?.completion_tokens || 0,
          totalTokens: data?.usage?.total_tokens || 0,
        },
      };
    }

    // Parse SSE stream from OpenAI-compatible API
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const toolMap = new Map();
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr || payloadStr === '[DONE]') continue;
        const parsed = safeParseJson(payloadStr);
        if (!parsed) continue;

        if (parsed.usage) {
          usage = {
            promptTokens: parsed.usage.prompt_tokens || 0,
            completionTokens: parsed.usage.completion_tokens || 0,
            totalTokens: parsed.usage.total_tokens || 0,
          };
        }

        const delta = parsed?.choices?.[0]?.delta;
        if (delta?.content) {
          content += delta.content;
          if (typeof onChunk === 'function') onChunk(delta.content);
        }
        if (Array.isArray(delta?.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const current = toolMap.get(idx) || {
              id: tc.id || `call_${idx}`,
              name: '',
              rawArgs: '',
            };
            if (tc.id) current.id = tc.id;
            if (tc.function?.name) current.name += tc.function.name;
            if (tc.function?.arguments) current.rawArgs += tc.function.arguments;
            toolMap.set(idx, current);
          }
        }
      }
    }

    const toolCalls = [...toolMap.values()].map((tc) => ({
      id: tc.id,
      name: tc.name,
      arguments: safeParseJson(tc.rawArgs),
    }));

    return { content, toolCalls, usage };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AppError(504, 'AI_PROVIDER_TIMEOUT', 'AI provider request timed out.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function safeParseJson(raw) {
  if (!raw || typeof raw !== 'string') return raw && typeof raw === 'object' ? raw : {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
