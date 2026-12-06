export const RECOMMENDATION_CACHE_TTL_MS = 5 * 60 * 1000;

export const recommendationCache = new Map();
export const similarityCache = new Map();

export function invalidateUserRecommendationCache(userId) {
  if (!userId) return;
  const prefix = `${userId}:`;
  for (const key of recommendationCache.keys()) {
    if (key.startsWith(prefix)) recommendationCache.delete(key);
  }
}

export function invalidateDestinationSimilarityCache(destinationId) {
  if (!destinationId) return;
  const prefix = `${destinationId}:`;
  for (const key of similarityCache.keys()) {
    if (key.startsWith(prefix)) similarityCache.delete(key);
  }
  // Candidate sets across all similarity entries may also include this destination
  similarityCache.clear();
}

export function invalidateAllRecommendationCaches() {
  recommendationCache.clear();
  similarityCache.clear();
}
