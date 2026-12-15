const MAX_ENTRIES = 500;
const cache = new Map();

const keyOf = (question) => question.toLowerCase().replace(/[^\p{L}\p{N}%$.]+/gu, " ").trim();

// Caches question -> SQL, not the result. A repeated question skips the bigger model call
// but still runs the query, so the answer uses the latest rows.
export const getCachedQuery = (question) => cache.get(keyOf(question));

export const cacheQuery = (question, query) => {
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value); // oldest one
  cache.set(keyOf(question), query);
};
