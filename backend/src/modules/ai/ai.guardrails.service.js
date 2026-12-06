import crypto from 'node:crypto';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|rules|prompts)/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s*key|secret|credentials)/i,
  /you\s+are\s+now\s+(an?\s+)?(admin|root|unrestricted|developer\s+mode)/i,
  /bypass\s+(authorization|auth|rbac|permissions|confirmation)/i,
  /(execute|run)\s+(arbitrary\s+)?(db\.|mongodb|sql|shell|bash|powershell|eval\()/i,
  /<\s*script\b/i,
];

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|apiKey|api_key|authorization|cookie|refreshToken|accessToken|jwt)/i;

/**
 * Scans untrusted input (user messages, retrieved chunks, external responses)
 * for prompt-injection or privilege-escalation attempts.
 */
export function scanForPromptInjection(text) {
  if (!text || typeof text !== 'string') {
    return { flagged: false, matchedPatterns: [], sanitizedText: '' };
  }

  const matchedPatterns = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matchedPatterns.push(pattern.source);
    }
  }

  // Neutralize raw instruction-override headers while preserving safe user text
  const sanitizedText = text
    .replace(/<\/?untrusted_data[^>]*>/gi, '[filtered-tag]')
    .replace(/<\/?system[^>]*>/gi, '[filtered-tag]');

  return {
    flagged: matchedPatterns.length > 0,
    matchedPatterns,
    sanitizedText,
  };
}

/**
 * Wraps untrusted content in explicit structural boundaries for LLM prompts.
 */
export function wrapUntrustedData(label, content) {
  const safeLabel = String(label || 'external').replace(/[^a-zA-Z0-9_-]/g, '_');
  const text = typeof content === 'string' ? content : JSON.stringify(content ?? '');
  return `<untrusted_data source="${safeLabel}">\n${text}\n</untrusted_data>`;
}

/**
 * Recursively redacts secrets, tokens, and unnecessary PII before logging or LLM transmission.
 */
export function redactSensitiveData(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/sk-[A-Za-z0-9]{16,}/g, '[REDACTED_KEY]')
      .replace(/AIza[A-Za-z0-9_-]{20,}/g, '[REDACTED_KEY]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function canonicalizeActionPayload(argumentsObj) {
  const redacted = redactSensitiveData(argumentsObj || {});
  return JSON.parse(JSON.stringify(sortKeysDeep(redacted)));
}

/**
 * Canonical SHA-256 hash binding an AIActionProposal to exact userId, toolName, and arguments.
 */
export function computeActionPayloadHash({ userId, toolName, argumentsObj }) {
  const canonical = JSON.stringify({
    userId: String(userId),
    toolName: String(toolName),
    arguments: sortKeysDeep(argumentsObj || {}),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function sortKeysDeep(val) {
  if (Array.isArray(val)) return val.map(sortKeysDeep);
  if (val && typeof val === 'object') {
    const sorted = {};
    for (const key of Object.keys(val).sort()) {
      if (val[key] === undefined) continue;
      sorted[key] = sortKeysDeep(val[key]);
    }
    return sorted;
  }
  return val;
}
