import type { DbQueryClient } from './db.js';

export type CacheBucket =
  | 'accounts'
  | 'groups'
  | 'devices'
  | 'settings'
  | 'drafts'
  | 'publishedMeta'
  | 'publishedVersions'
  | 'preview'
  | 'heartbeat'
  | 'syncLogs'
  | 'auditLogs';

export const SERVER_CACHE_TTL = {
  authMs: 5_000,
  entityMs: 10_000,
  publishedMetaMs: 15_000,
  telemetryMs: 10_000,
} as const;

const IMMUTABLE_VERSION_CACHE_LIMIT = 16;

interface CacheEntry {
  value: unknown;
  expiresAt: number | null;
  bucket: CacheBucket;
}

interface ClientCacheStore {
  entries: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<unknown>>;
  immutableKeys: string[];
  generations: Map<CacheBucket, number>;
}

const clientCaches = new WeakMap<object, ClientCacheStore>();
const nonCachingClients = new WeakSet<object>();

export function markClientNonCaching(client: DbQueryClient): void {
  nonCachingClients.add(client);
}

export function isClientCachingEnabled(client: DbQueryClient): boolean {
  return !nonCachingClients.has(client);
}

function getStore(client: DbQueryClient): ClientCacheStore {
  let store = clientCaches.get(client);
  if (!store) {
    store = {
      entries: new Map(),
      inFlight: new Map(),
      immutableKeys: [],
      generations: new Map(),
    };
    clientCaches.set(client, store);
  }
  return store;
}

export function getCachedValue<T>(client: DbQueryClient, key: string): T | undefined {
  if (!isClientCachingEnabled(client)) return undefined;
  const store = getStore(client);
  const entry = store.entries.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
    store.entries.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function setCachedValue<T>(
  client: DbQueryClient,
  bucket: CacheBucket,
  key: string,
  value: T,
  ttlMs: number | null
): void {
  if (!isClientCachingEnabled(client)) return;
  const store = getStore(client);

  if (ttlMs === null) {
    const existingIdx = store.immutableKeys.indexOf(key);
    if (existingIdx >= 0) {
      store.immutableKeys.splice(existingIdx, 1);
    }
    store.immutableKeys.push(key);
    while (store.immutableKeys.length > IMMUTABLE_VERSION_CACHE_LIMIT) {
      const oldest = store.immutableKeys.shift();
      if (oldest) store.entries.delete(oldest);
    }
  }

  store.entries.set(key, {
    value,
    expiresAt: ttlMs === null ? null : Date.now() + ttlMs,
    bucket,
  });
}

export async function cachedRead<T>(
  client: DbQueryClient,
  bucket: CacheBucket,
  key: string,
  ttlMs: number | null,
  loader: () => Promise<T>
): Promise<T> {
  if (!isClientCachingEnabled(client)) {
    return loader();
  }

  const hit = getCachedValue<T>(client, key);
  if (hit !== undefined) {
    return hit;
  }

  const store = getStore(client);
  const existingPromise = store.inFlight.get(key) as Promise<T> | undefined;
  if (existingPromise) {
    return existingPromise;
  }

  const genAtStart = store.generations.get(bucket) ?? 0;

  const pending = loader()
    .then((result) => {
      if ((store.generations.get(bucket) ?? 0) === genAtStart) {
        setCachedValue(client, bucket, key, result, ttlMs);
      }
      return result;
    })
    .finally(() => {
      if (store.inFlight.get(key) === pending) {
        store.inFlight.delete(key);
      }
    });

  store.inFlight.set(key, pending);
  return pending;
}

export function invalidateCacheBuckets(
  client: DbQueryClient,
  buckets: readonly CacheBucket[]
): void {
  const store = clientCaches.get(client);
  if (!store) return;
  const bucketSet = new Set(buckets);

  for (const bucket of bucketSet) {
    store.generations.set(bucket, (store.generations.get(bucket) ?? 0) + 1);
  }

  for (const [key, entry] of store.entries.entries()) {
    if (bucketSet.has(entry.bucket)) {
      store.entries.delete(key);
      const immIdx = store.immutableKeys.indexOf(key);
      if (immIdx >= 0) store.immutableKeys.splice(immIdx, 1);
    }
  }
  for (const key of store.inFlight.keys()) {
    const entryBucket = inferBucketFromKey(key);
    if (!entryBucket || bucketSet.has(entryBucket)) {
      store.inFlight.delete(key);
    }
  }
}

export function clearServerCache(client: DbQueryClient): void {
  const store = clientCaches.get(client);
  if (!store) return;
  store.entries.clear();
  store.inFlight.clear();
  store.immutableKeys = [];
}

function inferBucketFromKey(key: string): CacheBucket | null {
  if (key.startsWith('account')) return 'accounts';
  if (key.startsWith('groups')) return 'groups';
  if (key.startsWith('devices')) return 'devices';
  if (key.startsWith('settings')) return 'settings';
  if (key.startsWith('drafts')) return 'drafts';
  if (key.startsWith('published:meta')) return 'publishedMeta';
  if (key.startsWith('published:list')) return 'publishedVersions';
  if (key.startsWith('published:ver:')) return 'publishedVersions';
  if (key.startsWith('preview:')) return 'preview';
  if (key.startsWith('heartbeat:')) return 'heartbeat';
  if (key.startsWith('synclogs:')) return 'syncLogs';
  if (key.startsWith('auditlogs:')) return 'auditLogs';
  return null;
}

export function inferCacheBucketsFromSql(sql: string): CacheBucket[] {
  const norm = sql.toLowerCase();
  const buckets = new Set<CacheBucket>();

  if (norm.includes('accounts') || norm.includes('group_permissions')) {
    buckets.add('accounts');
  }
  if (norm.includes('groups')) {
    buckets.add('groups');
    buckets.add('devices');
    buckets.add('accounts');
    buckets.add('preview');
  }
  if (norm.includes('devices')) {
    buckets.add('devices');
    buckets.add('groups');
    buckets.add('preview');
  }
  if (norm.includes('router_settings')) {
    buckets.add('settings');
    buckets.add('preview');
  }
  if (norm.includes('draft_actions')) {
    buckets.add('drafts');
  }
  if (norm.includes('published_configs')) {
    buckets.add('publishedMeta');
    buckets.add('publishedVersions');
    buckets.add('preview');
  }
  if (norm.includes('router_heartbeats')) {
    buckets.add('heartbeat');
  }
  if (norm.includes('router_sync_logs')) {
    buckets.add('syncLogs');
  }
  if (norm.includes('audit_logs')) {
    buckets.add('auditLogs');
  }

  return [...buckets];
}

export function invalidateCacheForSql(client: DbQueryClient, sql: string): void {
  const buckets = inferCacheBucketsFromSql(sql);
  if (buckets.length > 0) {
    invalidateCacheBuckets(client, buckets);
  }
}
