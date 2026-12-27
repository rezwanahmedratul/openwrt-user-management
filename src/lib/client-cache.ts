import type {
  Account,
  AuditLog,
  ConfigPreviewResponse,
  Device,
  DraftStateSummary,
  DuplicateCheckResponse,
  Group,
  PublishedConfig,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSyncLog,
} from './types.js';

export const CLIENT_CACHE_TTL = {
  dashboardMs: 20_000,
  entitiesMs: 45_000,
  previewMs: 30_000,
  versionsMs: 60_000,
  telemetryMs: 10_000,
  logsMs: 15_000,
  dupCheckMs: 15_000,
} as const;

interface CacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
  ttlMs: number | null;
}

const PERSISTED_CACHE_PREFIX = 'openwrt_cc:';
const PERSISTED_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const store = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const generationMap = new Map<string, number>();
const revalidationListeners = new Set<() => void>();

export function subscribeCacheRevalidation(listener: () => void): () => void {
  revalidationListeners.add(listener);
  return () => {
    revalidationListeners.delete(listener);
  };
}

export function emitCacheRevalidated(): void {
  for (const listener of revalidationListeners) {
    listener();
  }
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function getStorage(): Storage | null {
  if (!isBrowser()) return null;
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isPersistableKey(key: string): boolean {
  return key === 'dashboard' || key === 'devices' || key === 'groups';
}

function readPersistedEntry<T>(key: string): { data: T; fetchedAt: number } | undefined {
  if (!isPersistableKey(key)) return undefined;
  const storage = getStorage();
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(PERSISTED_CACHE_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { data?: T; fetchedAt?: number };
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'number' ||
      Date.now() - parsed.fetchedAt >= PERSISTED_MAX_AGE_MS
    ) {
      storage.removeItem(PERSISTED_CACHE_PREFIX + key);
      return undefined;
    }
    return { data: parsed.data as T, fetchedAt: parsed.fetchedAt };
  } catch {
    return undefined;
  }
}

function writePersistedEntry<T>(key: string, data: T, fetchedAt: number): void {
  if (!isPersistableKey(key)) return;
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(
      PERSISTED_CACHE_PREFIX + key,
      JSON.stringify({ data, fetchedAt })
    );
  } catch {
    // Ignore quota or restricted storage errors
  }
}

function removePersistedEntry(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(PERSISTED_CACHE_PREFIX + key);
  } catch {
    // Ignore storage errors
  }
}

function removePersistedByPrefix(prefix: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const fullPrefix = PERSISTED_CACHE_PREFIX + prefix;
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

function clearPersistedEntries(): void {
  removePersistedByPrefix('');
}

export function getClientCacheEntry<T>(key: string): T | undefined {
  if (!isBrowser()) return undefined;
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.ttlMs !== null && Date.now() - entry.fetchedAt >= entry.ttlMs) {
    store.delete(key);
    return undefined;
  }
  return entry.data as T;
}

export function getClientCacheAnyAge<T>(key: string): T | undefined {
  if (!isBrowser()) return undefined;
  return (store.get(key)?.data as T | undefined) ?? readPersistedEntry<T>(key)?.data;
}

export function setClientCacheEntry<T>(
  key: string,
  data: T,
  ttlMs: number | null,
  options?: { fetchedAt?: number; persist?: boolean }
): void {
  if (!isBrowser()) return;
  const fetchedAt = options?.fetchedAt ?? Date.now();
  store.set(key, {
    data,
    fetchedAt,
    ttlMs,
  });
  if (options?.persist !== false) {
    writePersistedEntry(key, data, fetchedAt);
  }
}

export function deleteClientCacheByPrefix(prefix: string): void {
  if (!isBrowser()) return;
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
      generationMap.set(key, (generationMap.get(key) ?? 0) + 1);
    }
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) {
      inFlight.delete(key);
    }
  }
  removePersistedByPrefix(prefix);
}

export function invalidateClientCacheKeys(keys: readonly string[]): void {
  if (!isBrowser()) return;
  for (const key of keys) {
    if (key.endsWith('*')) {
      deleteClientCacheByPrefix(key.slice(0, -1));
    } else {
      store.delete(key);
      inFlight.delete(key);
      generationMap.set(key, (generationMap.get(key) ?? 0) + 1);
      removePersistedEntry(key);
    }
  }
}

export function clearClientCache(): void {
  store.clear();
  inFlight.clear();
  generationMap.clear();
  clearPersistedEntries();
}

export async function cachedClientFetch<T>(
  key: string,
  ttlMs: number | null,
  fetcher: () => Promise<T>
): Promise<T> {
  if (!isBrowser()) {
    return fetcher();
  }

  const hit = getClientCacheEntry<T>(key);
  if (hit !== undefined) {
    return hit;
  }

  const persisted = readPersistedEntry<T>(key);
  if (persisted !== undefined) {
    const isFreshWithinTtl =
      ttlMs !== null && Date.now() - persisted.fetchedAt < ttlMs;
    if (isFreshWithinTtl) {
      setClientCacheEntry(key, persisted.data, ttlMs, {
        fetchedAt: persisted.fetchedAt,
        persist: false,
      });
      return persisted.data;
    }
    if (!inFlight.has(key)) {
      const genAtStart = generationMap.get(key) ?? 0;
      const prevSerialized = JSON.stringify(persisted.data);
      const bg = fetcher()
        .then((data) => {
          if ((generationMap.get(key) ?? 0) === genAtStart) {
            setClientCacheEntry(key, data, ttlMs);
            if (JSON.stringify(data) !== prevSerialized) {
              emitCacheRevalidated();
            }
          }
          return data;
        })
        .catch(() => persisted.data)
        .finally(() => {
          if (inFlight.get(key) === bg) {
            inFlight.delete(key);
          }
        });
      inFlight.set(key, bg);
    }
    return persisted.data;
  }

  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const genAtStart = generationMap.get(key) ?? 0;

  const pending = fetcher()
    .then((data) => {
      if ((generationMap.get(key) ?? 0) === genAtStart) {
        setClientCacheEntry(key, data, ttlMs);
      }
      return data;
    })
    .finally(() => {
      if (inFlight.get(key) === pending) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, pending);
  return pending;
}

// ============================================================================
// Structured Slice Helpers & Optimistic Mutation Sync
// ============================================================================

export const CACHE_KEYS = {
  dashboard: 'dashboard',
  groups: 'groups',
  devices: 'devices',
  configPreview: 'config:preview',
  configVersions: 'config:versions',
  configVersion: (version: number) => `config:version:${version}`,
  adminAccounts: 'admin:accounts',
  adminSettings: 'admin:settings',
  accessControlSettings: 'settings:access-control',
  adminRouterPrefix: 'admin:router:',
  adminLogsPrefix: 'admin:logs:',
  dupCheckPrefix: 'dupcheck:',
} as const;

export function syncGroupsCache(groups: Group[], draftState?: DraftStateSummary): void {
  setClientCacheEntry(
    CACHE_KEYS.groups,
    { groups, draftState },
    CLIENT_CACHE_TTL.entitiesMs
  );
}

export function syncDevicesCache(devices: Device[], draftState?: DraftStateSummary): void {
  setClientCacheEntry(
    CACHE_KEYS.devices,
    { devices, draftState },
    CLIENT_CACHE_TTL.entitiesMs
  );
}

export function applyAccountUpsertToCache(account: Account): void {
  if (!isBrowser()) return;
  const cached = getClientCacheEntry<{ accounts: Account[]; groups: Group[] }>(
    CACHE_KEYS.adminAccounts
  );
  if (cached) {
    const idx = cached.accounts.findIndex((a) => a.id === account.id);
    const nextAccounts =
      idx >= 0
        ? cached.accounts.map((a) => (a.id === account.id ? account : a))
        : [...cached.accounts, account];
    setClientCacheEntry(
      CACHE_KEYS.adminAccounts,
      { ...cached, accounts: nextAccounts },
      CLIENT_CACHE_TTL.entitiesMs
    );
  }
  invalidateClientCacheKeys([`${CACHE_KEYS.adminLogsPrefix}*`]);
}

export function applyAccountDeleteToCache(accountId: string): void {
  if (!isBrowser()) return;
  const cached = getClientCacheEntry<{ accounts: Account[]; groups: Group[] }>(
    CACHE_KEYS.adminAccounts
  );
  if (cached) {
    setClientCacheEntry(
      CACHE_KEYS.adminAccounts,
      {
        ...cached,
        accounts: cached.accounts.filter((a) => a.id !== accountId),
      },
      CLIENT_CACHE_TTL.entitiesMs
    );
  }
  invalidateClientCacheKeys([`${CACHE_KEYS.adminLogsPrefix}*`]);
}

export function invalidatePublishedVersionCaches(): void {
  invalidateClientCacheKeys([
    CACHE_KEYS.configVersions,
    CACHE_KEYS.configPreview,
    CACHE_KEYS.dashboard,
    CACHE_KEYS.devices,
    CACHE_KEYS.groups,
    CACHE_KEYS.adminSettings,
    CACHE_KEYS.accessControlSettings,
    `${CACHE_KEYS.dupCheckPrefix}*`,
  ]);
}

export function applyPublishedToCache(
  published: PublishedConfig,
  restoredSnapshot: boolean
): void {
  if (!isBrowser()) return;
  setClientCacheEntry(
    CACHE_KEYS.configVersion(published.version),
    { version: published },
    null
  );
  const keysToClear = [
    CACHE_KEYS.configVersions,
    CACHE_KEYS.configPreview,
    CACHE_KEYS.dashboard,
    CACHE_KEYS.devices,
    CACHE_KEYS.groups,
    CACHE_KEYS.adminSettings,
    CACHE_KEYS.accessControlSettings,
    `${CACHE_KEYS.adminLogsPrefix}*`,
    `${CACHE_KEYS.adminRouterPrefix}*`,
  ];
  if (restoredSnapshot) {
    keysToClear.push(
      CACHE_KEYS.adminAccounts,
      `${CACHE_KEYS.dupCheckPrefix}*`
    );
  }
  invalidateClientCacheKeys(keysToClear);
}

export type CachedSliceTypes = {
  preview: ConfigPreviewResponse & { draftState: DraftStateSummary };
  versions: { versions: PublishedConfigMeta[] };
  version: { version: PublishedConfig };
  dupCheck: DuplicateCheckResponse;
  router: {
    heartbeat: RouterHeartbeat | null;
    syncLogs: RouterSyncLog[];
    syncTotal: number;
    latestPublished: PublishedConfigMeta | null;
  };
  logs: { items: AuditLog[]; total: number };
};
