import type {
  Account,
  AuditLog,
  BulkImportParsedLine,
  ConfigPreviewResponse,
  Device,
  DraftActionListItem,
  DraftStateSummary,
  DuplicateCheckResponse,
  Group,
  PermissionLevel,
  PublishedConfig,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSettings,
  RouterSyncLog,
} from './types.js';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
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
  firebaseConfigured: boolean;
  projectId: string;
  databaseConfigured?: boolean;
  databaseError?: string | null;
}

export interface SessionResponse {
  token: string;
  account: Account;
  draftState: DraftStateSummary;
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
  databaseError?: string | null;
}

export const api = {
  getAuthConfig: () => apiFetch<AuthConfigResponse>('/api/auth/config'),

  getSessionStatus: () => apiFetch<SessionStatusResponse>('/api/auth/session-status'),

  createSession: async (idToken: string) => {
    const res = await apiFetch<SessionResponse>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
    setAuthToken(res.token);
    return res;
  },

  logout: async () => {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
  },

  getMe: () => apiFetch<{ account: Account; draftState: DraftStateSummary }>('/api/me'),

  getDashboard: () => apiFetch<DashboardResponse>('/api/dashboard'),

  getGroups: () => apiFetch<{ groups: Group[]; draftState: DraftStateSummary }>('/api/groups'),

  createGroup: (payload: {
    name: string;
    description?: string;
    enabled?: boolean;
    startDate?: string | null;
    stopDate?: string | null;
    startTime?: string | null;
    stopTime?: string | null;
    weekdays?: string[];
  }) =>
    apiFetch<{ group: Group; draftState: DraftStateSummary }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGroup: (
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
  ) =>
    apiFetch<{ group: Group; draftState: DraftStateSummary }>(`/api/groups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteGroup: (id: string) =>
    apiFetch<{ ok: boolean; draftState: DraftStateSummary }>(`/api/groups/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getDevices: (params?: { groupId?: string; status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.groupId) qs.set('groupId', params.groupId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ devices: Device[]; draftState: DraftStateSummary }>(`/api/devices${suffix}`);
  },

  checkDuplicate: (payload: { mac?: string; name?: string; excludeId?: string }) =>
    apiFetch<DuplicateCheckResponse>('/api/devices/check-duplicate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createDevice: (payload: {
    mac: string;
    name: string;
    enabled: boolean;
    groupId: string | null;
  }) =>
    apiFetch<{ device: Device; draftState: DraftStateSummary }>('/api/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateDevice: (
    id: string,
    payload: Partial<{
      mac: string;
      name: string;
      enabled: boolean;
      groupId: string | null;
    }>
  ) =>
    apiFetch<{ device: Device; draftState: DraftStateSummary }>(`/api/devices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteDevice: (id: string) =>
    apiFetch<{ ok: boolean; draftState: DraftStateSummary }>(`/api/devices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  bulkImportDevices: (payload: {
    text: string;
    groupId: string | null;
    enabled: boolean;
    dryRun?: boolean;
  }) =>
    apiFetch<{
      importedCount: number;
      skippedCount: number;
      report: BulkImportParsedLine[];
      draftState: DraftStateSummary;
    }>('/api/devices/bulk-import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getConfigPreview: () =>
    apiFetch<ConfigPreviewResponse & { draftState: DraftStateSummary }>('/api/config/preview'),

  getDraftActions: () =>
    apiFetch<{ actions: DraftActionListItem[]; draftState: DraftStateSummary }>(
      '/api/config/draft-actions'
    ),

  getConfigVersions: () =>
    apiFetch<{ versions: PublishedConfigMeta[] }>('/api/config/versions'),

  getConfigVersion: (version: number) =>
    apiFetch<{ version: PublishedConfig }>(`/api/config/versions/${version}`),

  applyConfigVersion: (version: number) =>
    apiFetch<{
      published: PublishedConfig;
      restoredFromVersion: number;
      discardedActionCount: number;
      draftState: DraftStateSummary;
    }>(`/api/config/versions/${version}/apply`, {
      method: 'POST',
    }),

  undoDraft: () =>
    apiFetch<{ action: { summary: string }; draftState: DraftStateSummary }>('/api/config/undo', {
      method: 'POST',
    }),

  redoDraft: () =>
    apiFetch<{ action: { summary: string }; draftState: DraftStateSummary }>('/api/config/redo', {
      method: 'POST',
    }),

  publishDraft: () =>
    apiFetch<{ published: PublishedConfig; draftState: DraftStateSummary }>('/api/config/publish', {
      method: 'POST',
    }),

  getAdminAccounts: () =>
    apiFetch<{ accounts: Account[]; groups: Group[] }>('/api/admin/accounts'),

  inviteAccount: (payload: {
    email: string;
    name?: string;
    role: 'ADMIN' | 'MEMBER';
    permissions: Array<{ groupId: string; permission: PermissionLevel }>;
  }) =>
    apiFetch<{ account: Account }>('/api/admin/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAccount: (
    id: string,
    payload: {
      name?: string;
      role?: 'ADMIN' | 'MEMBER';
      status?: 'ACTIVE' | 'DISABLED';
      permissions?: Array<{ groupId: string; permission: PermissionLevel }>;
    }
  ) =>
    apiFetch<{ account: Account }>(`/api/admin/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAccount: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getAdminSettings: () =>
    apiFetch<{ settings: RouterSettings; draftState: DraftStateSummary }>('/api/admin/settings'),

  updateAdminSettings: (payload: {
    baseFirewallTemplate?: string;
    allowAllMode?: boolean;
  }) =>
    apiFetch<{ settings: RouterSettings; draftState: DraftStateSummary }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAdminLogs: (params?: { limit?: number; offset?: number; targetType?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined && params.offset > 0) qs.set('offset', String(params.offset));
    if (params?.targetType && params.targetType !== 'ALL') qs.set('targetType', params.targetType);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ items: AuditLog[]; total: number }>(`/api/admin/logs${suffix}`);
  },

  getAdminRouter: (params?: { limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined && params.offset > 0) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{
      heartbeat: RouterHeartbeat | null;
      syncLogs: RouterSyncLog[];
      syncTotal: number;
      latestPublished: PublishedConfigMeta | null;
    }>(`/api/admin/router${suffix}`);
  },

  simulateRouterSync: (limit?: number) => {
    const qs = new URLSearchParams();
    if (limit !== undefined) qs.set('limit', String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{
      heartbeat: RouterHeartbeat | null;
      syncLogs: RouterSyncLog[];
      syncTotal: number;
      latestPublished: PublishedConfigMeta | null;
      draftState: DraftStateSummary;
    }>(`/api/admin/router/simulate-sync${suffix}`, { method: 'POST' });
  },
};
