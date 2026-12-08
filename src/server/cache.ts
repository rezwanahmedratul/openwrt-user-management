import type { DbQueryClient } from './db.js';

export type CacheBucket =
  | 'accounts'
  | 'groups'
  | 'devices'
  | 'settings'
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
  const txScope = txScopes.get(client);
  if (txScope) {
    for (const b of buckets) txScope.buckets.add(b);
    return;
  }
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

const txScopes = new WeakMap<object, { root: DbQueryClient; buckets: Set<CacheBucket> }>();

export function registerTransactionCacheScope(tx: DbQueryClient, root: DbQueryClient): void {
  markClientNonCaching(tx);
  txScopes.set(tx, { root, buckets: new Set() });
}

export function commitTransactionCacheInvalidations(tx: DbQueryClient): void {
  const scope = txScopes.get(tx);
  if (!scope) return;
  txScopes.delete(tx);
  if (scope.buckets.size > 0) {
    invalidateCacheBuckets(scope.root, [...scope.buckets]);
  }
}

export function discardTransactionCacheInvalidations(tx: DbQueryClient): void {
  txScopes.delete(tx);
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
  if (key.startsWith('published:meta')) return 'publishedMeta';
  if (key.startsWith('published:list')) return 'publishedVersions';
  if (key.startsWith('published:ver:')) return 'publishedVersions';
  if (key.startsWith('preview:')) return 'preview';
  if (key.startsWith('heartbeat:')) return 'heartbeat';
  if (key.startsWith('synclogs:')) return 'syncLogs';
  if (key.startsWith('auditlogs:')) return 'auditLogs';
  return null;
}

export function invalidateAccountCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['accounts']);
}

export function invalidateGroupCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['groups', 'devices', 'accounts', 'preview']);
}

export function invalidateDeviceCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['devices', 'groups', 'preview']);
}

export function invalidateSettingsCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['settings', 'preview']);
}

export function invalidatePublishedCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['publishedMeta', 'publishedVersions', 'preview']);
}

export function invalidateTelemetryCache(client: DbQueryClient, kinds: ('heartbeat' | 'syncLogs')[] = ['heartbeat', 'syncLogs']): void {
  invalidateCacheBuckets(client, kinds);
}

export function invalidateAuditLogCache(client: DbQueryClient): void {
  invalidateCacheBuckets(client, ['auditLogs']);
}

const PUBLISHED_BODY_CACHE_LIMIT = 8;
const publishedBodyCache = new Map<string, { firewallText: string; ethersText: string }>();

export function clearPublishedConfigCache(): void {
  publishedBodyCache.clear();
}

export function setPublishedBodyCache(
  version: number,
  hash: string,
  firewallText: string,
  ethersText: string
): void {
  const key = `${version}:${hash}`;
  if (publishedBodyCache.has(key)) {
    publishedBodyCache.delete(key);
  }
  publishedBodyCache.set(key, { firewallText, ethersText });
  if (publishedBodyCache.size > PUBLISHED_BODY_CACHE_LIMIT) {
    const oldest = publishedBodyCache.keys().next().value;
    if (oldest !== undefined) publishedBodyCache.delete(oldest);
  }
}

export function getPublishedBodyFromCache(
  version: number,
  hash: string
): { firewallText: string; ethersText: string } | null {
  return publishedBodyCache.get(`${version}:${hash}`) ?? null;
}
