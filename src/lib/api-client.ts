import {
  applyAccountDeleteToCache,
  applyAccountUpsertToCache,
  applyDeviceDeleteToCache,
  applyDeviceUpsertToCache,
  applyGroupDeleteToCache,
  applyGroupUpsertToCache,
  applyPublishedToCache,
  applySettingsToCache,
  applyUndoRedoToCache,
  CACHE_KEYS,
  cachedClientFetch,
  clearClientCache,
  CLIENT_CACHE_TTL,
  getClientCacheEntry,
  invalidateClientCacheKeys,
  setClientCacheEntry,
  syncGroupsCache,
} from './client-cache.js';
import type {
  AccessControlSettings,
  Account,
  AccountRole,
  AuditLog,
  BulkImportParsedLine,
  ClientPublishOp,
  ConfigPreviewResponse,
  Device,
  DraftActionListItem,
  DraftStateSummary,
  DuplicateCheckResponse,
  DuplicateFieldStatus,
  Group,
  PermissionLevel,
  PublishedConfig,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSettings,
  RouterSyncLog,
} from './types.js';

let inMemoryAuthToken: string | null = null;
let lastMutationTimestamp = 0;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function getLastMutationAt(): number {
  return lastMutationTimestamp;
}

function markMutation(): void {
  lastMutationTimestamp = Date.now();
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  headers.set('X-Requested-With', 'OpenWrtAccessManager');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export interface AuthConfigResponse {
  app?: string;
  apiVersion?: number;
  capabilities?: {
    mobilePkceAuth?: boolean;
    slidingRefresh?: boolean;
    splitLogout?: boolean;
  };
  firebaseConfigured: boolean;
  projectId: string;
  databaseConfigured?: boolean;
}

export interface SessionResponse {
  token: string;
  expiresAt?: string;
  account: Account;
  draftState: DraftStateSummary;
}

export interface MobileAuthCodeResponse {
  code: string;
  expiresIn: number;
}

export interface DashboardResponse {
  stats: {
    totalDevices: number;
    allowedDevices: number;
    blockedDevices: number;
    totalGroups: number;
    activeGroups: number;
    ungroupedCount: number;
  };
  groups: Group[];
  draftState: DraftStateSummary;
  heartbeat: RouterHeartbeat | null;
  syncLogs: RouterSyncLog[];
  recentActivity: AuditLog[];
}

export interface SessionStatusResponse {
  authenticated: boolean;
  account: Account | null;
  draftState: DraftStateSummary | null;
  firebaseConfigured: boolean;
  projectId: string;
  databaseConfigured?: boolean;
}

export const api = {
  getAuthConfig: () => apiFetch<AuthConfigResponse>('/api/auth/config'),

  getSessionStatus: () => apiFetch<SessionStatusResponse>('/api/auth/session-status'),

  createSession: async (idToken: string) => {
    clearClientCache();
    const res = await apiFetch<SessionResponse>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  createMobileAuthCode: (idToken: string, codeChallenge: string) =>
    apiFetch<MobileAuthCodeResponse>('/api/auth/mobile-code', {
      method: 'POST',
      body: JSON.stringify({ idToken, codeChallenge }),
    }),

  logout: async () => {
    try {
      await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      clearClientCache();
    }
  },

  logoutAll: async () => {
    try {
      await apiFetch<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' });
    } finally {
      setAuthToken(null);
      clearClientCache();
    }
  },

  getMe: () => apiFetch<{ account: Account; draftState: DraftStateSummary }>('/api/me'),

  getDashboard: () =>
    cachedClientFetch(CACHE_KEYS.dashboard, CLIENT_CACHE_TTL.dashboardMs, async () => {
      const res = await apiFetch<DashboardResponse>('/api/dashboard');
      syncGroupsCache(res.groups, res.draftState);
      return res;
    }),

  getGroups: () =>
    cachedClientFetch(CACHE_KEYS.groups, CLIENT_CACHE_TTL.entitiesMs, () =>
      apiFetch<{ groups: Group[]; draftState: DraftStateSummary }>('/api/groups')
    ),

  createGroup: async (payload: {
    name: string;
    description?: string;
    enabled?: boolean;
    startDate?: string | null;
    stopDate?: string | null;
    startTime?: string | null;
    stopTime?: string | null;
    weekdays?: string[];
  }) => {
    const res = await apiFetch<{ group: Group; draftState: DraftStateSummary }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    markMutation();
    if (res.group) {
      applyGroupUpsertToCache(res.group, res.draftState);
    }
    return res;
  },

  updateGroup: async (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      enabled: boolean;
      startDate: string | null;
      stopDate: string | null;
      startTime: string | null;
      stopTime: string | null;
      weekdays: string[];
    }>
  ) => {
    const res = await apiFetch<{ group: Group; draftState: DraftStateSummary }>(
      `/api/groups/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    markMutation();
    if (res.group) {
      applyGroupUpsertToCache(res.group, res.draftState);
    }
    return res;
  },

  deleteGroup: async (id: string) => {
    const res = await apiFetch<{ ok: boolean; draftState: DraftStateSummary }>(
      `/api/groups/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
    markMutation();
    applyGroupDeleteToCache(id, res.draftState);
    return res;
  },

  getDevices: async (params?: {
    groupId?: string;
    status?: string;
    search?: string;
    includeGroups?: boolean;
  }) => {
    const hasFilters = Boolean(params?.groupId || params?.status || params?.search);
    if (!hasFilters && params?.includeGroups) {
      const devHit = getClientCacheEntry<{ devices: Device[]; draftState?: DraftStateSummary }>(
        CACHE_KEYS.devices
      );
      const grpHit = getClientCacheEntry<{ groups: Group[]; draftState?: DraftStateSummary }>(
        CACHE_KEYS.groups
      );
      if (devHit && grpHit && devHit.draftState) {
        return Promise.resolve({
          devices: devHit.devices,
          groups: grpHit.groups,
          draftState: devHit.draftState,
        });
      }
      const res = await cachedClientFetch(
        CACHE_KEYS.devices,
        CLIENT_CACHE_TTL.entitiesMs,
        async () => {
          const payload = await apiFetch<{
            devices: Device[];
            groups?: Group[];
            draftState: DraftStateSummary;
          }>('/api/devices?includeGroups=1');
          if (payload.groups) {
            syncGroupsCache(payload.groups, payload.draftState);
          }
          return payload;
        }
      );
      if (res.groups) {
        return res;
      }
      const hydratedGroups =
        getClientCacheEntry<{ groups: Group[] }>(CACHE_KEYS.groups)?.groups ??
        (await api.getGroups()).groups;
      return {
        ...res,
        groups: hydratedGroups,
      };
    }

    if (!hasFilters) {
      return cachedClientFetch(CACHE_KEYS.devices, CLIENT_CACHE_TTL.entitiesMs, () =>
        apiFetch<{ devices: Device[]; groups?: Group[]; draftState: DraftStateSummary }>(
          '/api/devices'
        )
      );
    }

    const qs = new URLSearchParams();
    if (params?.groupId) qs.set('groupId', params.groupId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    if (params?.includeGroups) qs.set('includeGroups', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ devices: Device[]; groups?: Group[]; draftState: DraftStateSummary }>(
      `/api/devices${suffix}`
    );
  },

  checkDuplicate: (payload: {
    mac?: string;
    name?: string;
    excludeId?: string;
    macs?: string[];
    names?: string[];
  }) => {
    if (payload.macs || payload.names) {
      return apiFetch<
        DuplicateCheckResponse & {
          existingMacs?: Record<string, DuplicateFieldStatus>;
          existingNames?: Record<string, DuplicateFieldStatus>;
        }
      >('/api/devices/check-duplicate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    const key = `${CACHE_KEYS.dupCheckPrefix}${payload.mac ?? ''}|${(payload.name ?? '').toLowerCase()}|${payload.excludeId ?? ''}`;
    return cachedClientFetch(key, CLIENT_CACHE_TTL.dupCheckMs, () =>
      apiFetch<DuplicateCheckResponse>('/api/devices/check-duplicate', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    );
  },

  createDevice: async (payload: {
    mac: string;
    name: string;
    enabled: boolean;
    groupId: string | null;
  }) => {
    const res = await apiFetch<{ device: Device; draftState: DraftStateSummary }>('/api/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    markMutation();
    if (res.device) {
      applyDeviceUpsertToCache(res.device, res.draftState);
    }
    return res;
  },

  updateDevice: async (
    id: string,
    payload: Partial<{
      mac: string;
      name: string;
      enabled: boolean;
      groupId: string | null;
    }>
  ) => {
    const res = await apiFetch<{ device: Device; draftState: DraftStateSummary }>(
      `/api/devices/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    markMutation();
    if (res.device) {
      applyDeviceUpsertToCache(res.device, res.draftState);
    }
    return res;
  },

  deleteDevice: async (id: string) => {
    const res = await apiFetch<{ ok: boolean; draftState: DraftStateSummary }>(
      `/api/devices/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
    markMutation();
    applyDeviceDeleteToCache(id, res.draftState);
    return res;
  },

  bulkImportDevices: async (payload: {
    text: string;
    groupId: string | null;
    enabled: boolean;
    dryRun?: boolean;
  }) => {
    const res = await apiFetch<{
      importedCount: number;
      skippedCount: number;
      report: BulkImportParsedLine[];
      draftState: DraftStateSummary;
    }>('/api/devices/bulk-import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!payload.dryRun && res.importedCount > 0) {
      markMutation();
      invalidateClientCacheKeys([
        CACHE_KEYS.devices,
        CACHE_KEYS.groups,
        CACHE_KEYS.dashboard,
        CACHE_KEYS.configPreview,
        CACHE_KEYS.draftActions,
        `${CACHE_KEYS.adminLogsPrefix}*`,
        `${CACHE_KEYS.dupCheckPrefix}*`,
      ]);
    }
    return res;
  },

  getConfigPreview: () =>
    cachedClientFetch(CACHE_KEYS.configPreview, CLIENT_CACHE_TTL.previewMs, () =>
      apiFetch<ConfigPreviewResponse & { draftState: DraftStateSummary }>('/api/config/preview')
    ),

  getDraftActions: () =>
    cachedClientFetch(CACHE_KEYS.draftActions, CLIENT_CACHE_TTL.previewMs, () =>
      apiFetch<{ actions: DraftActionListItem[]; draftState: DraftStateSummary }>(
        '/api/config/draft-actions'
      )
    ),

  getConfigVersions: () =>
    cachedClientFetch(CACHE_KEYS.configVersions, CLIENT_CACHE_TTL.versionsMs, () =>
      apiFetch<{ versions: PublishedConfigMeta[] }>('/api/config/versions')
    ),

  getConfigVersion: (version: number) =>
    cachedClientFetch(CACHE_KEYS.configVersion(version), null, () =>
      apiFetch<{ version: PublishedConfig }>(`/api/config/versions/${version}`)
    ),

  applyConfigVersion: async (version: number) => {
    const res = await apiFetch<{
      published: PublishedConfig;
      restoredFromVersion: number;
      discardedActionCount: number;
      draftState: DraftStateSummary;
    }>(`/api/config/versions/${version}/apply`, {
      method: 'POST',
    });
    markMutation();
    applyPublishedToCache(res.published, true);
    return res;
  },

  undoDraft: async () => {
    const res = await apiFetch<{ action: { summary: string }; draftState: DraftStateSummary }>(
      '/api/config/undo',
      {
        method: 'POST',
      }
    );
    markMutation();
    applyUndoRedoToCache();
    return res;
  },

  redoDraft: async () => {
    const res = await apiFetch<{ action: { summary: string }; draftState: DraftStateSummary }>(
      '/api/config/redo',
      {
        method: 'POST',
      }
    );
    markMutation();
    applyUndoRedoToCache();
    return res;
  },

  publishDraft: async (operations?: ClientPublishOp[]) => {
    const res = await apiFetch<{ published: PublishedConfig; draftState: DraftStateSummary }>(
      '/api/config/publish',
      {
        method: 'POST',
        ...(operations ? { body: JSON.stringify({ operations }) } : {}),
      }
    );
    markMutation();
    applyPublishedToCache(res.published, true);
    return res;
  },

  getAdminAccounts: () =>
    cachedClientFetch(CACHE_KEYS.adminAccounts, CLIENT_CACHE_TTL.entitiesMs, async () => {
      const res = await apiFetch<{ accounts: Account[]; groups: Group[] }>('/api/admin/accounts');
      syncGroupsCache(res.groups);
      return res;
    }),

  inviteAccount: async (payload: {
    email: string;
    name?: string;
    role: AccountRole;
    permissions: Array<{ groupId: string; permission: PermissionLevel }>;
  }) => {
    const res = await apiFetch<{ account: Account }>('/api/admin/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    markMutation();
    applyAccountUpsertToCache(res.account);
    return res;
  },

  updateAccount: async (
    id: string,
    payload: {
      name?: string;
      role?: AccountRole;
      status?: 'ACTIVE' | 'DISABLED';
      permissions?: Array<{ groupId: string; permission: PermissionLevel }>;
    }
  ) => {
    const res = await apiFetch<{ account: Account }>(
      `/api/admin/accounts/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    markMutation();
    applyAccountUpsertToCache(res.account);
    return res;
  },

  deleteAccount: async (id: string) => {
    const res = await apiFetch<{ ok: boolean }>(
      `/api/admin/accounts/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
    markMutation();
    applyAccountDeleteToCache(id);
    return res;
  },

  getAdminSettings: () =>
    cachedClientFetch(CACHE_KEYS.adminSettings, CLIENT_CACHE_TTL.entitiesMs, () =>
      apiFetch<{ settings: RouterSettings; draftState: DraftStateSummary }>('/api/admin/settings')
    ),

  getAccessControlSettings: () =>
    cachedClientFetch(CACHE_KEYS.accessControlSettings, CLIENT_CACHE_TTL.entitiesMs, () =>
      apiFetch<{ accessControl: AccessControlSettings; draftState: DraftStateSummary }>(
        '/api/settings/access-control'
      )
    ),

  updateAdminSettings: async (payload: {
    baseFirewallTemplate?: string;
    allowAllMode?: boolean;
  }) => {
    const res = await apiFetch<{ settings: RouterSettings; draftState: DraftStateSummary }>(
      '/api/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    markMutation();
    applySettingsToCache(res.settings, res.draftState);
    return res;
  },

  getAdminLogs: (params?: {
    limit?: number;
    offset?: number;
    targetType?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined && params.offset > 0) qs.set('offset', String(params.offset));
    if (params?.targetType && params.targetType !== 'ALL') qs.set('targetType', params.targetType);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const cacheKey = `${CACHE_KEYS.adminLogsPrefix}${params?.targetType ?? 'ALL'}|${params?.search ?? ''}|${params?.limit ?? 10}|${params?.offset ?? 0}`;
    return cachedClientFetch(cacheKey, CLIENT_CACHE_TTL.logsMs, () =>
      apiFetch<{ items: AuditLog[]; total: number }>(`/api/admin/logs${suffix}`)
    );
  },

  getAdminRouter: (params?: { limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined && params.offset > 0) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const cacheKey = `${CACHE_KEYS.adminRouterPrefix}${params?.limit ?? 10}|${params?.offset ?? 0}`;
    return cachedClientFetch(cacheKey, CLIENT_CACHE_TTL.telemetryMs, () =>
      apiFetch<{
        heartbeat: RouterHeartbeat | null;
        syncLogs: RouterSyncLog[];
        syncTotal: number;
        latestPublished: PublishedConfigMeta | null;
      }>(`/api/admin/router${suffix}`)
    );
  },

  simulateRouterSync: async (limit?: number) => {
    const qs = new URLSearchParams();
    if (limit !== undefined) qs.set('limit', String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiFetch<{
      heartbeat: RouterHeartbeat | null;
      syncLogs: RouterSyncLog[];
      syncTotal: number;
      latestPublished: PublishedConfigMeta | null;
      draftState: DraftStateSummary;
    }>(`/api/admin/router/simulate-sync${suffix}`, { method: 'POST' });
    markMutation();
    setClientCacheEntry(
      `${CACHE_KEYS.adminRouterPrefix}${limit ?? 10}|0`,
      {
        heartbeat: res.heartbeat,
        syncLogs: res.syncLogs,
        syncTotal: res.syncTotal,
        latestPublished: res.latestPublished,
      },
      CLIENT_CACHE_TTL.telemetryMs
    );
    invalidateClientCacheKeys([CACHE_KEYS.dashboard, `${CACHE_KEYS.adminLogsPrefix}*`]);
    return res;
  },
};
