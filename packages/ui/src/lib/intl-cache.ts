const MAX_INTL_CACHE = 256;

/** Bounded LRU cache for `Intl` formatters with safe `RangeError` fallback. */
export function cachedIntl<T extends V, V = T>(
  cache: Map<string, V>,
  key: string,
  build: () => T,
  fallback: () => T,
): T {
  const existing = cache.get(key) as T | undefined;
  if (existing !== undefined) {
    cache.delete(key);
    cache.set(key, existing);
    return existing;
  }
  let created: T;
  try {
    created = build();
  } catch (error) {
    if (error instanceof RangeError) {
      created = fallback();
    } else {
      throw error;
    }
  }
  if (cache.size >= MAX_INTL_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, created);
  return created;
}
