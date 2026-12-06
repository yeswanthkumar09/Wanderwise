import { apiRequest, readCookie } from '@/services/apiClient';
import { useAuthStore } from '@/stores/useAuthStore';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

export async function getAiHealth() {
  const res = await apiRequest('/ai/health');
  return res.data;
}

export async function getAiCapabilities() {
  const res = await apiRequest('/ai/capabilities');
  return res.data;
}

export async function listAiConversations({ status = 'ACTIVE', page = 1, limit = 25 } = {}) {
  const params = new URLSearchParams({ status, page: String(page), limit: String(limit) });
  const res = await apiRequest(`/ai/conversations?${params.toString()}`);
  return res.data;
}

export async function createAiConversation({ title, tripId } = {}) {
  const res = await apiRequest('/ai/conversations', {
    method: 'POST',
    body: { ...(title ? { title } : {}), ...(tripId ? { tripId } : {}) },
  });
  return res.data;
}

export async function getAiConversation(conversationId) {
  const res = await apiRequest(`/ai/conversations/${conversationId}`);
  return res.data;
}

export async function updateAiConversation(conversationId, payload) {
  const res = await apiRequest(`/ai/conversations/${conversationId}`, {
    method: 'PATCH',
    body: payload,
  });
  return res.data;
}

export async function deleteAiConversation(conversationId) {
  const res = await apiRequest(`/ai/conversations/${conversationId}`, {
    method: 'DELETE',
  });
  return res.data;
}

export async function confirmAiAction(actionId) {
  const res = await apiRequest(`/ai/actions/${actionId}/confirm`, {
    method: 'POST',
  });
  return res.data;
}

export async function rejectAiAction(actionId) {
  const res = await apiRequest(`/ai/actions/${actionId}/reject`, {
    method: 'POST',
  });
  return res.data;
}

/**
 * Sends a Copilot message over authenticated SSE streaming when supported,
 * falling back cleanly to JSON parsing if the response is JSON.
 */
export async function sendAiMessageStream({ conversationId, content, tripId = null, onEvent }) {
  const accessToken = useAuthStore.getState()?.accessToken || null;
  const csrfToken = readCookie('ww_csrf_token');

  const response = await fetch(
    `${API_BASE_URL}/ai/conversations/${conversationId}/messages?stream=true`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      },
      body: JSON.stringify({ content, ...(tripId ? { tripId } : {}) }),
    }
  );

  const contentType = response.headers?.get?.('content-type') || '';

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      errBody = null;
    }
    throw new Error(
      errBody?.error?.message || `Copilot request failed (${response.status}).`
    );
  }

  if (!contentType.includes('text/event-stream') || !response.body?.getReader) {
    const payload = await response.json();
    const data = payload?.data || payload;
    if (typeof onEvent === 'function') {
      onEvent('done', data);
    }
    return data;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';
  let finalData = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line) {
        currentEvent = 'message';
        continue;
      }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const rawJson = line.slice(5).trim();
        try {
          const parsed = JSON.parse(rawJson);
          if (currentEvent === 'error') {
            throw new Error(parsed?.message || 'Copilot streaming error.');
          }
          if (currentEvent === 'done') {
            finalData = parsed;
          }
          if (typeof onEvent === 'function') {
            onEvent(currentEvent, parsed);
          }
        } catch (err) {
          if (currentEvent === 'error') throw err;
        }
      }
    }
  }

  return finalData;
}
