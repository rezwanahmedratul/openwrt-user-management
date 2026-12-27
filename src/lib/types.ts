export type AccountRole = 'ADMIN' | 'MANAGER' | 'MEMBER';
export type AccountStatus = 'ACTIVE' | 'DISABLED';
export type PermissionLevel = 'VIEW' | 'MANAGE';
export type SyncStatus = 'applied' | 'failed' | 'rolled_back';

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface GroupPermission {
  id: string;
  accountId: string;
  groupId: string;
  groupName?: string;
  permission: PermissionLevel;
}

export interface Account {
  id: string;
  email: string;
  firebaseUid: string | null;
  name: string;
  avatarUrl: string | null;
  role: AccountRole;
  status: AccountStatus;
  tokenVersion?: number;
  createdAt: string;
  updatedAt: string;
  groupPermissions: GroupPermission[];
}

export interface Group {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  startDate: string | null;
  stopDate: string | null;
  startTime: string | null;
  stopTime: string | null;
  weekdays: Weekday[];
  createdAt: string;
  updatedAt: string;
  deviceCount?: number;
  allowedCount?: number;
}

export interface Device {
  id: string;
  mac: string;
  name: string;
  enabled: boolean;
  groupId: string | null;
  groupName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AllowAllDurationUnit = 'hours' | 'days';

export interface AllowAllDurationSpec {
  unit: AllowAllDurationUnit;
  value: number;
}

export interface RouterSettings {
  id: number;
  baseFirewallTemplate: string;
  allowAllMode: boolean;
  allowAllUntil: string | null;
  allowAllSetByRole: AccountRole | null;
  hasUnpublishedChanges: boolean;
  updatedAt: string;
}

export interface AccessControlSettings {
  allowAllMode: boolean;
  allowAllUntil: string | null;
  allowAllSetByRole: AccountRole | null;
}

export interface RebootRequest {
  id: string;
  requestedAt: string;
  expiresAt: string;
  requestedById?: string | null;
  requestedByName?: string | null;
}

export interface DraftAction {
  id: string;
  seq: number;
  actorId: string | null;
  actorName?: string;
  actorLabel?: string | null;
  actionType: string;
  summary: string;
  inversePayload: Record<string, unknown>;
  forwardPayload: Record<string, unknown>;
  entityKeys: string[];
  targetGroupIds: string[];
  undone: boolean;
  undoneByAdmin: boolean;
  createdAt: string;
}

export interface DraftActionListItem {
  id: string;
  seq: number;
  actorId: string | null;
  actorName?: string;
  actorLabel?: string | null;
  actionType: string;
  summary: string;
  undone: boolean;
  undoneByAdmin: boolean;
  canUndo: boolean;
  canRedo: boolean;
  blockedReason: string | null;
  createdAt: string;
}

export interface PublishedConfigSnapshot {
  groups: Group[];
  devices: Device[];
  baseFirewallTemplate: string;
  allowAllMode: boolean;
}

export interface PublishedConfigMeta {
  id: string;
  version: number;
  hash: string;
  publishedById: string | null;
  publishedByName?: string;
  publishedByLabel?: string | null;
  restorable?: boolean;
  restoredFromVersion?: number | null;
  createdAt: string;
}

export interface PublishedConfig extends PublishedConfigMeta {
  firewallText: string;
  ethersText: string;
  snapshot?: PublishedConfigSnapshot | null;
}

export interface RouterSyncLog {
  id: string;
  version: number;
  status: SyncStatus;
  error: string | null;
  createdAt: string;
}

export interface RouterHeartbeat {
  id: string;
  uptime: number;
  openwrtVersion: string;
  configVersion: number;
  cpuUsage: number;
  memoryUsage: number;
  diskFree: number;
  wanStatus: string;
  clientCount: number;
  lastError: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorName?: string;
  actorEmail?: string;
  actorLabel?: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface DraftStateSummary {
  hasUnpublishedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoSummary: string | null;
  redoSummary: string | null;
  undoBlockedReason?: string | null;
  redoBlockedReason?: string | null;
  pendingActionCount: number;
  latestPublishedVersion: number;
  latestPublishedHash: string | null;
  routerAppliedVersion: number | null;
  routerOnline: boolean;
  allowAllMode: boolean;
  allowAllUntil?: string | null;
  allowAllSetByRole?: AccountRole | null;
}

export interface DuplicateFieldStatus {
  exists: boolean;
  hidden: boolean;
  message: string;
  deviceId?: string;
  deviceName?: string;
  groupName?: string | null;
}

export interface DuplicateCheckResponse {
  mac: DuplicateFieldStatus;
  name: DuplicateFieldStatus;
  existingMacs?: Record<string, DuplicateFieldStatus>;
  existingNames?: Record<string, DuplicateFieldStatus>;
}

export interface BulkImportParsedLine {
  lineNumber: number;
  raw: string;
  mac: string | null;
  name: string;
  status: 'valid' | 'duplicate_in_batch' | 'duplicate_in_db' | 'invalid';
  reason?: string;
}

export interface ConfigPreviewResponse {
  draft: {
    firewallText: string;
    ethersText: string;
    hash: string;
  };
  published: {
    version: number;
    hash: string;
    firewallText: string;
    ethersText: string;
    createdAt: string;
    publishedByName?: string;
    restorable?: boolean;
    restoredFromVersion?: number | null;
  } | null;
  hasChanges: boolean;
  allowAllMode: boolean;
}

export type ClientPublishOp =
  | {
      kind: 'group.create';
      clientId: string;
      name: string;
      description: string;
      enabled: boolean;
      startDate: string | null;
      stopDate: string | null;
      startTime: string | null;
      stopTime: string | null;
      weekdays: Weekday[];
    }
  | {
      kind: 'group.update';
      id: string;
      patch: Partial<{
        name: string;
        description: string;
        enabled: boolean;
        startDate: string | null;
        stopDate: string | null;
        startTime: string | null;
        stopTime: string | null;
        weekdays: Weekday[];
      }>;
    }
  | {
      kind: 'group.delete';
      id: string;
    }
  | {
      kind: 'device.create';
      clientId: string;
      mac: string;
      name: string;
      enabled: boolean;
      groupId: string | null;
    }
  | {
      kind: 'device.update';
      id: string;
      patch: Partial<{
        mac: string;
        name: string;
        enabled: boolean;
        groupId: string | null;
      }>;
    }
  | {
      kind: 'device.delete';
      id: string;
    }
  | {
      kind: 'settings.update';
      patch: Partial<{
        baseFirewallTemplate: string;
        allowAllMode: boolean;
        allowAllUntil: string | null;
        allowAllDuration: AllowAllDurationSpec | null;
      }>;
    };
