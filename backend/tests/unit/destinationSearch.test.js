import { describe, expect, it } from 'vitest';
import {
  MAX_SEARCH_TOKENS,
  buildDestinationSearchTokens,
  extractNormalizedWords,
  normalizeSearchText,
  parseSearchQuery,
} from '../../src/modules/destinations/destination.search.js';

describe('Destination Search Utility (Unicode, Tokenization, Priority & 150-Token Cap)', () => {
  it('folds Latin diacritics (composed & decomposed identically) without corrupting non-Latin scripts', () => {
    expect(normalizeSearchText('Zürich')).toBe('zurich');
    expect(normalizeSearchText('Zu\u0308rich')).toBe('zurich'); // NFD decomposed
    expect(normalizeSearchText("Côte d'Azur")).toBe("cote d'azur");
    expect(normalizeSearchText('मनाली')).toBe('मनाली');
    expect(normalizeSearchText('がっこう')).toBe('がっこう');
    expect(normalizeSearchText('Йошкар-Ола')).toBe('йошкар-ола');

    expect(extractNormalizedWords("Côte d'Azur Saint-Malo")).toEqual([
      'cote',
      'd',
      'azur',
      'saint',
      'malo',
    ]);
    expect(extractNormalizedWords('京都Cultural')).toEqual(['京都', 'cultural']);
  });

  it('parses empty, punctuation-only, stopword-only, mixed, and repeated queries deterministically', () => {
    expect(parseSearchQuery('   ')).toEqual({ mode: 'EMPTY', tokens: [], phrase: '' });
    expect(parseSearchQuery('--- !!! ...')).toEqual({
      mode: 'NO_VALID_TOKENS',
      tokens: [],
      phrase: '',
    });
    expect(parseSearchQuery('the and in')).toEqual({
      mode: 'STOPWORD_ONLY',
      tokens: ['the', 'and', 'in'],
      phrase: 'the and in',
    });
    expect(parseSearchQuery('the Kyoto in Kyoto')).toEqual({
      mode: 'FILTER',
      tokens: ['kyoto'],
      phrase: 'kyoto',
    });
  });

  it('enforces strict 150-token cap, priority preservation, >12 char words, and determinism', () => {
    const longWord = 'supercalifragilisticexpialidocious';
    const manyAttractions = Array.from({ length: 15 }, (_, i) => ({
      name: `AttractionPlace${i + 1}Landmark`,
    }));

    const doc = {
      name: `Kyoto ${longWord}`,
      cityLocality: 'KyotoCityAlpha',
      stateProvince: 'KyotoPrefectureBeta',
      country: 'JapanCountryGamma',
      categories: ['CULTURE', 'HERITAGE', 'ADVENTURE'],
      knownAttractions: manyAttractions,
      shortDescription:
        'Ancient temples and scenic trails across mountain valleys with historic gardens and rivers.',
    };

    const tokens1 = buildDestinationSearchTokens(doc);
    const tokens2 = buildDestinationSearchTokens(doc);

    expect(tokens1).toEqual(tokens2); // Deterministic
    expect(tokens1.length).toBeLessThanOrEqual(MAX_SEARCH_TOKENS);
    expect(new Set(tokens1).size).toBe(tokens1.length); // Deduplicated
    // 1-char name prefix & long word retained
    expect(tokens1).toContain('k');
    expect(tokens1).toContain('kyoto');
    expect(tokens1).toContain(longWord);
    // Attractions beyond 10 are not indexed
    expect(tokens1).not.toContain('attractionplace11landmark');

    // Extreme input exceeding 150 tokens even in Tier 1/2 still caps strictly at 150
    const massiveDoc = {
      name: Array.from({ length: 20 }, (_, i) => `${String.fromCharCode(97 + i)}x${i}longtokenname`).join(' '),
      cityLocality: 'VeryLongCityNameAlpha',
      country: 'VeryLongCountryNameBeta',
      categories: ['CULTURE', 'HERITAGE', 'NATURE'],
      knownAttractions: manyAttractions,
      shortDescription: 'Extra words in description.',
    };
    const capped = buildDestinationSearchTokens(massiveDoc);
    expect(capped.length).toBe(MAX_SEARCH_TOKENS);
    expect(capped[0]).toBe('a'); // Priority 1 name token preserved first
  });
});
