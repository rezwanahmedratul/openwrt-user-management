import type { DashboardResponse } from './api-client.js';
import type {
  Account,
  AuditLog,
  ConfigPreviewResponse,
  Device,
  DraftActionListItem,
  DraftStateSummary,
  DuplicateCheckResponse,
  Group,
  PublishedConfig,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSettings,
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

function emitCacheRevalidated(): void {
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

export function setClientCacheEntry<T>(key: string, data: T, ttlMs: number | null): void {
  if (!isBrowser()) return;
  const fetchedAt = Date.now();
  store.set(key, {
    data,
    fetchedAt,
    ttlMs,
  });
  writePersistedEntry(key, data, fetchedAt);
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
      setClientCacheEntry(key, persisted.data, ttlMs);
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
  draftActions: 'config:draft-actions',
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

function recalcGroupCounts(groups: Group[], devices: Device[]): Group[] {
  const counts = new Map<string, { total: number; allowed: number }>();
  for (const d of devices) {
    if (!d.groupId) continue;
    const entry = counts.get(d.groupId) ?? { total: 0, allowed: 0 };
    entry.total += 1;
    if (d.enabled) entry.allowed += 1;
    counts.set(d.groupId, entry);
  }
  return groups.map((g) => {
    const c = counts.get(g.id);
    return {
      ...g,
      deviceCount: c?.total ?? 0,
      allowedCount: c?.allowed ?? 0,
    };
  });
}

function sortDevices(devices: Device[]): Device[] {
  return [...devices].sort((a, b) => {
    const cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    return cmp !== 0 ? cmp : a.mac.localeCompare(b.mac);
  });
}

function sortGroups(groups: Group[]): Group[] {
  return [...groups].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

function syncDerivedDeviceCaches(
  nextDevices: Device[] | null,
  draftState: DraftStateSummary
): void {
  const grpCached = getClientCacheEntry<{ groups: Group[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.groups
  );
  if (grpCached && nextDevices) {
    syncGroupsCache(recalcGroupCounts(grpCached.groups, nextDevices), draftState);
  } else if (grpCached) {
    invalidateClientCacheKeys([CACHE_KEYS.groups]);
  }

  const dashCached = getClientCacheEntry<DashboardResponse>(CACHE_KEYS.dashboard);
  if (dashCached) {
    if (nextDevices) {
      const nextGroups = recalcGroupCounts(dashCached.groups, nextDevices);
      const allowedDevices = nextDevices.filter((d) => d.enabled).length;
      setClientCacheEntry<DashboardResponse>(
        CACHE_KEYS.dashboard,
        {
          ...dashCached,
          groups: nextGroups,
          draftState,
          stats: {
            ...dashCached.stats,
            totalDevices: nextDevices.length,
            allowedDevices,
            blockedDevices: nextDevices.length - allowedDevices,
            ungroupedCount: nextDevices.filter((d) => d.groupId === null).length,
          },
        },
        CLIENT_CACHE_TTL.dashboardMs
      );
    } else {
      invalidateClientCacheKeys([CACHE_KEYS.dashboard]);
    }
  }

  invalidateClientCacheKeys([
    CACHE_KEYS.configPreview,
    CACHE_KEYS.draftActions,
    `${CACHE_KEYS.adminLogsPrefix}*`,
    `${CACHE_KEYS.dupCheckPrefix}*`,
  ]);
}

export function applyDeviceUpsertToCache(
  device: Device,
  draftState: DraftStateSummary
): void {
  if (!isBrowser()) return;

  const devCached = getClientCacheEntry<{ devices: Device[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.devices
  );
  let nextDevices: Device[] | null = null;
  if (devCached) {
    const idx = devCached.devices.findIndex((d) => d.id === device.id);
    nextDevices =
      idx >= 0
        ? sortDevices(devCached.devices.map((d) => (d.id === device.id ? device : d)))
        : sortDevices([...devCached.devices, device]);
    syncDevicesCache(nextDevices, draftState);
  }

  syncDerivedDeviceCaches(nextDevices, draftState);
}

export function applyDeviceDeleteToCache(
  deviceId: string,
  draftState: DraftStateSummary
): void {
  if (!isBrowser()) return;

  const devCached = getClientCacheEntry<{ devices: Device[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.devices
  );
  let nextDevices: Device[] | null = null;
  if (devCached) {
    nextDevices = devCached.devices.filter((d) => d.id !== deviceId);
    syncDevicesCache(nextDevices, draftState);
  }

  syncDerivedDeviceCaches(nextDevices, draftState);
}

export function applyGroupUpsertToCache(
  group: Group,
  draftState: DraftStateSummary
): void {
  if (!isBrowser()) return;

  const grpCached = getClientCacheEntry<{ groups: Group[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.groups
  );
  if (grpCached) {
    const idx = grpCached.groups.findIndex((g) => g.id === group.id);
    const nextGroups =
      idx >= 0
        ? sortGroups(grpCached.groups.map((g) => (g.id === group.id ? group : g)))
        : sortGroups([...grpCached.groups, group]);
    syncGroupsCache(nextGroups, draftState);
  }

  const devCached = getClientCacheEntry<{ devices: Device[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.devices
  );
  if (devCached) {
    const updatedDevices = devCached.devices.map((d) =>
      d.groupId === group.id ? { ...d, groupName: group.name } : d
    );
    syncDevicesCache(updatedDevices, draftState);
  }

  const dashCached = getClientCacheEntry<DashboardResponse>(CACHE_KEYS.dashboard);
  if (dashCached) {
    const idx = dashCached.groups.findIndex((g) => g.id === group.id);
    const nextGroups =
      idx >= 0
        ? sortGroups(dashCached.groups.map((g) => (g.id === group.id ? group : g)))
        : sortGroups([...dashCached.groups, group]);
    setClientCacheEntry<DashboardResponse>(
      CACHE_KEYS.dashboard,
      {
        ...dashCached,
        groups: nextGroups,
        draftState,
        stats: {
          ...dashCached.stats,
          totalGroups: nextGroups.length,
          activeGroups: nextGroups.filter((g) => g.enabled).length,
        },
      },
      CLIENT_CACHE_TTL.dashboardMs
    );
  }

  const accCached = getClientCacheEntry<{ accounts: Account[]; groups: Group[] }>(
    CACHE_KEYS.adminAccounts
  );
  if (accCached) {
    const idx = accCached.groups.findIndex((g) => g.id === group.id);
    const nextGroups =
      idx >= 0
        ? sortGroups(accCached.groups.map((g) => (g.id === group.id ? group : g)))
        : sortGroups([...accCached.groups, group]);
    setClientCacheEntry(
      CACHE_KEYS.adminAccounts,
      { ...accCached, groups: nextGroups },
      CLIENT_CACHE_TTL.entitiesMs
    );
  }

  invalidateClientCacheKeys([
    CACHE_KEYS.configPreview,
    CACHE_KEYS.draftActions,
    `${CACHE_KEYS.adminLogsPrefix}*`,
  ]);
}

export function applyGroupDeleteToCache(
  groupId: string,
  draftState: DraftStateSummary
): void {
  if (!isBrowser()) return;

  const grpCached = getClientCacheEntry<{ groups: Group[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.groups
  );
  if (grpCached) {
    syncGroupsCache(
      grpCached.groups.filter((g) => g.id !== groupId),
      draftState
    );
  }

  const devCached = getClientCacheEntry<{ devices: Device[]; draftState?: DraftStateSummary }>(
    CACHE_KEYS.devices
  );
  if (devCached) {
    syncDevicesCache(
      devCached.devices.map((d) =>
        d.groupId === groupId ? { ...d, groupId: null, groupName: null } : d
      ),
      draftState
    );
  }

  invalidateClientCacheKeys([
    CACHE_KEYS.dashboard,
    CACHE_KEYS.adminAccounts,
    CACHE_KEYS.configPreview,
    CACHE_KEYS.draftActions,
    `${CACHE_KEYS.adminLogsPrefix}*`,
  ]);
}

export function applySettingsToCache(
  settings: RouterSettings,
  draftState: DraftStateSummary
): void {
  if (!isBrowser()) return;
  setClientCacheEntry(
    CACHE_KEYS.adminSettings,
    { settings, draftState },
    CLIENT_CACHE_TTL.entitiesMs
  );
  invalidateClientCacheKeys([
    CACHE_KEYS.configPreview,
    CACHE_KEYS.draftActions,
    CACHE_KEYS.dashboard,
    CACHE_KEYS.devices,
    CACHE_KEYS.groups,
    `${CACHE_KEYS.adminLogsPrefix}*`,
  ]);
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
    CACHE_KEYS.draftActions,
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

export function applyUndoRedoToCache(): void {
  invalidateClientCacheKeys([
    CACHE_KEYS.dashboard,
    CACHE_KEYS.groups,
    CACHE_KEYS.devices,
    CACHE_KEYS.configPreview,
    CACHE_KEYS.draftActions,
    CACHE_KEYS.adminSettings,
    CACHE_KEYS.accessControlSettings,
    CACHE_KEYS.adminAccounts,
    `${CACHE_KEYS.adminLogsPrefix}*`,
    `${CACHE_KEYS.dupCheckPrefix}*`,
  ]);
}

export type CachedSliceTypes = {
  preview: ConfigPreviewResponse & { draftState: DraftStateSummary };
  draftActions: { actions: DraftActionListItem[]; draftState: DraftStateSummary };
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
