export interface CacheEntry<T> {
  data: T;
  etag?: string;
  fetchedAt: number;
  freshUntil: number;
  staleUntil: number;
}

const MAX_MEMORY_ENTRIES = 250;
const memoryCache = new Map<string, CacheEntry<unknown>>();

function evictIfNeeded() {
  if (memoryCache.size <= MAX_MEMORY_ENTRIES) return;
  const oldestKey = memoryCache.keys().next().value;
  if (oldestKey) memoryCache.delete(oldestKey);
}

export function getMemoryCache<T>(key: string): CacheEntry<T> | null {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  if (Date.now() > entry.staleUntil) {
    memoryCache.delete(key);
    return null;
  }
  return entry;
}

export function setMemoryCache<T>(
  key: string,
  data: T,
  freshTtlMs: number,
  staleTtlMs: number,
  etag?: string
): void {
  const now = Date.now();
  memoryCache.delete(key);
  memoryCache.set(key, {
    data,
    etag,
    fetchedAt: now,
    freshUntil: now + freshTtlMs,
    staleUntil: now + staleTtlMs,
  });
  evictIfNeeded();
}

export function invalidateMemoryCacheByPrefix(prefix: string): number {
  let removed = 0;
  for (const key of memoryCache.keys()) {
    if (key.includes(prefix)) {
      memoryCache.delete(key);
      removed += 1;
    }
  }
  return removed;
}

function getEdgeCache(): Cache | null {
  try {
    const c = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return c?.default ?? null;
  } catch {
    return null;
  }
}

export async function getEdgeCachedResponse(cacheUrl: string): Promise<Response | null> {
  const edge = getEdgeCache();
  if (!edge) return null;
  try {
    const match = await edge.match(new Request(cacheUrl, { method: 'GET' }));
    return match ?? null;
  } catch {
    return null;
  }
}

export async function putEdgeCachedResponse(
  cacheUrl: string,
  payload: unknown,
  freshSeconds: number,
  staleSeconds: number,
  extraHeaders?: Record<string, string>
): Promise<void> {
  const edge = getEdgeCache();
  if (!edge) return;
  try {
    const res = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${freshSeconds}, stale-while-revalidate=${staleSeconds}`,
        ...(extraHeaders || {}),
      },
    });
    await edge.put(new Request(cacheUrl, { method: 'GET' }), res);
  } catch {
    // Edge cache may be unavailable in some local dev runtimes; ignore safely
  }
}

export async function deleteEdgeCachedResponse(cacheUrl: string): Promise<void> {
  const edge = getEdgeCache();
  if (!edge) return;
  try {
    await edge.delete(new Request(cacheUrl, { method: 'GET' }));
  } catch {
    // ignore
  }
}

export function getCacheStats() {
  return {
    memoryEntries: memoryCache.size,
  };
}
