interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const DEFAULT_TTL_MS = 2 * 60 * 1000;

export async function cachedGetJson<T>(url: string, ttlMs = DEFAULT_TTL_MS): Promise<T> {
  const now = Date.now();
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const existing = inFlightRequests.get(url);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetch(url)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as T;
      if (responseCache.size > 120) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey) responseCache.delete(oldestKey);
      }
      responseCache.set(url, {data, expiresAt: Date.now() + ttlMs});
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(url);
    });

  inFlightRequests.set(url, promise);
  return promise;
}

export function prefetchJson(url: string, ttlMs = DEFAULT_TTL_MS): void {
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return;
  if (inFlightRequests.has(url)) return;
  void cachedGetJson(url, ttlMs).catch(() => undefined);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}
