export const MAX_SEARCH_TOKENS = 150;
export const MAX_WORD_LENGTH = 60;
export const MAX_PREFIX_LENGTH = 12;
export const MAX_ATTRACTIONS_INDEXED = 10;

export const SEARCH_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'into',
  'is',
  'it',
  'near',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

const wordSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('und', { granularity: 'word' })
    : null;

/**
 * Normalizes text safely across scripts:
 * 1. NFC normalize
 * 2. Strip combining diacritics ONLY on Latin script runs (preserving Devanagari matras,
 *    Japanese dakuten, Cyrillic й, etc.)
 * 3. Re-normalize NFC and lowercase
 */
export function normalizeSearchText(input) {
  if (input === null || input === undefined) return '';
  const nfc = String(input).normalize('NFC');
  const latinFolded = nfc.replace(/\p{Script=Latin}+/gu, (latinRun) =>
    latinRun.normalize('NFD').replace(/\p{M}+/gu, '')
  );
  return latinFolded.normalize('NFC').toLowerCase().trim();
}

/**
 * Extracts normalized, deduplicated word tokens from text using Intl.Segmenter
 * and Unicode-aware punctuation/apostrophe/hyphen splitting.
 */
export function extractNormalizedWords(input) {
  const normalized = normalizeSearchText(input);
  if (!normalized) return [];

  const rawSegments = wordSegmenter
    ? Array.from(wordSegmenter.segment(normalized))
        .filter((s) => s.isWordLike)
        .map((s) => s.segment)
    : normalized.split(/[^\p{L}\p{N}]+/u);

  const words = [];
  const seen = new Set();
  for (const seg of rawSegments) {
    const parts = seg.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    for (const part of parts) {
      const clipped = part.slice(0, MAX_WORD_LENGTH);
      if (!clipped || seen.has(clipped)) continue;
      seen.add(clipped);
      words.push(clipped);
    }
  }
  return words;
}

/**
 * Parses a public discovery query into a deterministic search intent:
 * - EMPTY: blank/whitespace-only query -> normal unfiltered browse
 * - NO_VALID_TOKENS: non-empty punctuation-only -> must return 0 results
 * - STOPWORD_ONLY: non-empty stopword-only -> query raw terms, never return full catalog
 * - FILTER: meaningful tokens (stopwords stripped) + normalized phrase
 */
export function parseSearchQuery(rawQuery) {
  const trimmed = String(rawQuery ?? '').trim();
  if (!trimmed) {
    return { mode: 'EMPTY', tokens: [], phrase: '' };
  }

  const rawWords = extractNormalizedWords(trimmed);
  if (rawWords.length === 0) {
    return { mode: 'NO_VALID_TOKENS', tokens: [], phrase: '' };
  }

  const meaningful = rawWords.filter((w) => !SEARCH_STOPWORDS.has(w));
  if (meaningful.length === 0) {
    return {
      mode: 'STOPWORD_ONLY',
      tokens: rawWords,
      phrase: rawWords.join(' '),
    };
  }

  return {
    mode: 'FILTER',
    tokens: meaningful,
    phrase: meaningful.join(' '),
  };
}

function addWordTokensWithLimit(targetSet, word, minPrefixLen) {
  if (!word || targetSet.size >= MAX_SEARCH_TOKENS) return;
  const maxPrefix = Math.min(word.length, MAX_PREFIX_LENGTH);
  for (let len = minPrefixLen; len <= maxPrefix; len += 1) {
    if (targetSet.size >= MAX_SEARCH_TOKENS) return;
    targetSet.add(word.slice(0, len));
  }
  if (word.length > MAX_PREFIX_LENGTH && targetSet.size < MAX_SEARCH_TOKENS) {
    targetSet.add(word);
  }
}

/**
 * Generates up to 150 deterministic, deduplicated search tokens in strict priority order:
 * 1. Destination name (1..12 prefixes + full word)
 * 2. City, state, country (2..12 prefixes + full word)
 * 3. Categories (2..12 prefixes + full word)
 * 4. First 10 attraction names in deterministic order (2..12 prefixes + full word)
 * 5. Short description non-stopword full words (>= 3 chars)
 */
export function buildDestinationSearchTokens(doc = {}) {
  const tokens = new Set();

  // 1. Destination name (1..12 prefixes so 1-char queries use the index)
  for (const word of extractNormalizedWords(doc.name)) {
    addWordTokensWithLimit(tokens, word, 1);
    if (tokens.size >= MAX_SEARCH_TOKENS) break;
  }

  // 2. City, state, country (2..12 prefixes)
  if (tokens.size < MAX_SEARCH_TOKENS) {
    const locationFields = [doc.cityLocality, doc.stateProvince, doc.country];
    for (const field of locationFields) {
      for (const word of extractNormalizedWords(field)) {
        addWordTokensWithLimit(tokens, word, 2);
        if (tokens.size >= MAX_SEARCH_TOKENS) break;
      }
      if (tokens.size >= MAX_SEARCH_TOKENS) break;
    }
  }

  // 3. Categories (2..12 prefixes)
  if (tokens.size < MAX_SEARCH_TOKENS && Array.isArray(doc.categories)) {
    for (const cat of doc.categories) {
      for (const word of extractNormalizedWords(cat)) {
        addWordTokensWithLimit(tokens, word, 2);
        if (tokens.size >= MAX_SEARCH_TOKENS) break;
      }
      if (tokens.size >= MAX_SEARCH_TOKENS) break;
    }
  }

  // 4. First 10 attraction names (2..12 prefixes)
  if (tokens.size < MAX_SEARCH_TOKENS && Array.isArray(doc.knownAttractions)) {
    const attractions = doc.knownAttractions.slice(0, MAX_ATTRACTIONS_INDEXED);
    for (const attr of attractions) {
      for (const word of extractNormalizedWords(attr?.name)) {
        addWordTokensWithLimit(tokens, word, 2);
        if (tokens.size >= MAX_SEARCH_TOKENS) break;
      }
      if (tokens.size >= MAX_SEARCH_TOKENS) break;
    }
  }

  // 5. Short description (full normalized non-stopword tokens >= 3 chars)
  if (tokens.size < MAX_SEARCH_TOKENS && doc.shortDescription) {
    for (const word of extractNormalizedWords(doc.shortDescription)) {
      if (word.length >= 3 && !SEARCH_STOPWORDS.has(word)) {
        tokens.add(word);
        if (tokens.size >= MAX_SEARCH_TOKENS) break;
      }
    }
  }

  return Array.from(tokens).slice(0, MAX_SEARCH_TOKENS);
}

/**
 * Converts a normalized ASCII/Latin query term into an accent-tolerant regex pattern
 * for MongoDB aggregation relevance scoring against stored fields (e.g. "zurich" matches "Zürich").
 */
export function buildAccentTolerantPattern(normalizedTerm) {
  const map = {
    a: '[aàáâãäå]',
    c: '[cç]',
    e: '[eèéêë]',
    i: '[iìíîï]',
    n: '[nñ]',
    o: '[oòóôõöø]',
    u: '[uùúûü]',
    y: '[yýÿ]',
  };
  let out = '';
  for (const ch of String(normalizedTerm || '')) {
    if (map[ch]) {
      out += map[ch];
    } else {
      out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return out;
}
