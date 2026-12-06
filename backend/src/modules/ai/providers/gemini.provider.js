import { AppError } from '../../../utils/AppError.js';

/**
 * Google Gemini Generative Language REST API adapter with functionDeclarations tool calling.
 */
export async function callGeminiProvider({
  apiKey,
  baseUrl,
  model,
  maxTokens,
  temperature,
  timeoutMs,
  messages,
  tools,
  onChunk = null,
}) {
  const chosenModel = model || 'gemini-2.0-flash';
  const root = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const endpoint = `${root}/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemParts = messages
    .filter((m) => m.role === 'system')
    .map((m) => ({ text: m.content }));

  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'user',
          parts: [{ text: `Tool "${m.name}" result:\n${m.content}` }],
        };
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content || '' }],
      };
    });

  const functionDeclarations = (tools || []).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.jsonSchema,
  }));

  const body = {
    ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
    contents,
    ...(functionDeclarations.length > 0
      ? { tools: [{ functionDeclarations }] }
      : {}),
    generationConfig: {
      maxOutputTokens: maxTokens || 2048,
      temperature: temperature ?? 0.3,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 25000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (response.status === 429) {
      throw new AppError(429, 'AI_PROVIDER_RATE_LIMITED', 'Gemini provider rate limit exceeded.');
    }

    if (!response.ok) {
      throw new AppError(
        response.status >= 500 ? 502 : response.status,
        'AI_PROVIDER_ERROR',
        `Gemini provider failed with status ${response.status}`
      );
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    if (!Array.isArray(parts) || parts.length === 0) {
      throw new AppError(
        502,
        'AI_PROVIDER_INVALID_RESPONSE',
        'Invalid response from Gemini provider.'
      );
    }

    let content = '';
    const toolCalls = [];
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.text) content += part.text;
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `gemini_call_${i}`,
          name: part.functionCall.name,
          arguments: part.functionCall.args || {},
        });
      }
    }

    if (content && typeof onChunk === 'function') {
      onChunk(content);
    }

    const usageMeta = data?.usageMetadata || {};
    return {
      content,
      toolCalls,
      usage: {
        promptTokens: usageMeta.promptTokenCount || 0,
        completionTokens: usageMeta.candidatesTokenCount || 0,
        totalTokens: usageMeta.totalTokenCount || 0,
      },
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw Object.assign(new Error('Gemini provider request timed out.'), {
        code: 'AI_PROVIDER_TIMEOUT',
        status: 504,
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
