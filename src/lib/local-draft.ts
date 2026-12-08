import { computeConfigHash, generateEthers, generateFirewall } from './config-generator.js';
import type { DashboardResponse } from './api-client.js';
import type {
  AccountRole,
  AllowAllDurationSpec,
  ClientPublishOp,
  ConfigPreviewResponse,
  Device,
  DraftActionListItem,
  DraftStateSummary,
  Group,
  PublishedConfig,
  RouterSettings,
  Weekday,
} from './types.js';

export interface LocalDraftAction {
  id: string;
  seq: number;
  summary: string;
  actorName: string;
  createdAt: string;
  ops: ClientPublishOp[];
}

export interface LocalDraftBaseState {
  groups: Group[];
  devices: Device[];
  devicesLoaded: boolean;
  settings: RouterSettings | null;
  dashboard: DashboardResponse | null;
  published: ConfigPreviewResponse['published'];
  latestPublishedVersion: number;
  latestPublishedHash: string | null;
  routerAppliedVersion: number | null;
  routerOnline: boolean;
  serverAllowAllMode: boolean;
  serverAllowAllUntil: string | null;
  serverAllowAllSetByRole: AccountRole | null;
}

export interface MergedLocalState {
  groups: Group[];
  devices: Device[];
  devicesLoaded: boolean;
  settings: RouterSettings | null;
  dashboard: DashboardResponse | null;
  draftState: DraftStateSummary;
  draftActions: DraftActionListItem[];
  activeOps: ClientPublishOp[];
  configPreview: ConfigPreviewResponse | null;
  pendingAllowAllDuration: AllowAllDurationSpec | null;
  hasAnyLocalEdits: boolean;
  hasPublishableChanges: boolean;
}

let nextLocalSeq = 1;

export function newLocalId(prefix: 'local_dev' | 'local_grp' | 'local_act'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createEmptyBaseState(): LocalDraftBaseState {
  return {
    groups: [],
    devices: [],
    devicesLoaded: false,
    settings: null,
    dashboard: null,
    published: null,
    latestPublishedVersion: 0,
    latestPublishedHash: null,
    routerAppliedVersion: null,
    routerOnline: false,
    serverAllowAllMode: false,
    serverAllowAllUntil: null,
    serverAllowAllSetByRole: null,
  };
}

/**
 * Merges a partial server snapshot into the local draft base state, ignoring
 * explicit `undefined` properties so conditional route fields never clobber
 * previously loaded slices.
 */
export function mergeLocalDraftBaseState(
  prev: LocalDraftBaseState,
  partial: Partial<LocalDraftBaseState>
): LocalDraftBaseState {
  const next: LocalDraftBaseState = { ...prev };
  for (const key of Object.keys(partial) as Array<keyof LocalDraftBaseState>) {
    const value = partial[key];
    if (value !== undefined) {
      (next as Record<keyof LocalDraftBaseState, unknown>)[key] = value;
    }
  }
  if (
    prev.groups === next.groups &&
    prev.devices === next.devices &&
    prev.devicesLoaded === next.devicesLoaded &&
    prev.settings === next.settings &&
    prev.dashboard === next.dashboard &&
    prev.published === next.published &&
    prev.latestPublishedVersion === next.latestPublishedVersion &&
    prev.latestPublishedHash === next.latestPublishedHash &&
    prev.routerAppliedVersion === next.routerAppliedVersion &&
    prev.routerOnline === next.routerOnline &&
    prev.serverAllowAllMode === next.serverAllowAllMode &&
    prev.serverAllowAllUntil === next.serverAllowAllUntil &&
    prev.serverAllowAllSetByRole === next.serverAllowAllSetByRole
  ) {
    return prev;
  }
  return next;
}

/**
 * Atomically updates baseState from a successful Publish or Apply Config Version response
 * so cross-route previews, settings, and version badges never observe stale snapshots.
 */
export function commitPublishedToBaseState(
  prev: LocalDraftBaseState,
  published: PublishedConfig,
  draftState: DraftStateSummary
): LocalDraftBaseState {
  return {
    ...prev,
    published: {
      version: published.version,
      hash: published.hash,
      firewallText: published.firewallText,
      ethersText: published.ethersText,
      createdAt: published.createdAt,
      publishedByName: published.publishedByName,
      restorable: published.restorable,
      restoredFromVersion: published.restoredFromVersion,
    },
    settings: prev.settings
      ? {
          ...prev.settings,
          allowAllMode: draftState.allowAllMode,
          allowAllUntil: draftState.allowAllUntil ?? null,
          allowAllSetByRole: draftState.allowAllSetByRole ?? null,
          hasUnpublishedChanges: false,
        }
      : null,
    latestPublishedVersion: draftState.latestPublishedVersion,
    latestPublishedHash: draftState.latestPublishedHash ?? published.hash,
    routerAppliedVersion: draftState.routerAppliedVersion ?? prev.routerAppliedVersion,
    routerOnline: draftState.routerOnline ?? prev.routerOnline,
    serverAllowAllMode: draftState.allowAllMode,
    serverAllowAllUntil: draftState.allowAllUntil ?? null,
    serverAllowAllSetByRole: draftState.allowAllSetByRole ?? null,
  };
}

function recomputeCounts(
  rawGroups: Group[],
  rawDevices: Device[]
): { groups: Group[]; devices: Device[] } {
  const groupNameMap = new Map<string, string>();
  for (const g of rawGroups) {
    groupNameMap.set(g.id, g.name);
  }

  const deviceCounts = new Map<string, { total: number; allowed: number }>();
  const devices = rawDevices.map((d) => {
    const resolvedGroupId = d.groupId && groupNameMap.has(d.groupId) ? d.groupId : null;
    if (resolvedGroupId) {
      const entry = deviceCounts.get(resolvedGroupId) ?? { total: 0, allowed: 0 };
      entry.total += 1;
      if (d.enabled) entry.allowed += 1;
      deviceCounts.set(resolvedGroupId, entry);
    }
    return {
      ...d,
      groupId: resolvedGroupId,
      groupName: resolvedGroupId ? (groupNameMap.get(resolvedGroupId) ?? null) : null,
    };
  });

  const groups = rawGroups.map((g) => {
    const counts = deviceCounts.get(g.id);
    return {
      ...g,
      deviceCount: counts?.total ?? 0,
      allowedCount: counts?.allowed ?? 0,
    };
  });

  return { groups, devices };
}

export function applyOpsToSnapshot(
  baseGroups: Group[],
  baseDevices: Device[],
  baseSettings: RouterSettings | null,
  ops: ClientPublishOp[]
): {
  groups: Group[];
  devices: Device[];
  settings: RouterSettings | null;
} {
  let groups = baseGroups.map((g) => ({ ...g, weekdays: [...g.weekdays] }));
  let devices = baseDevices.map((d) => ({ ...d }));
  let settings = baseSettings ? { ...baseSettings } : null;
  const now = new Date().toISOString();

  for (const op of ops) {
    switch (op.kind) {
      case 'group.create': {
        groups.push({
          id: op.clientId,
          name: op.name,
          description: op.description,
          enabled: op.enabled,
          startDate: op.startDate,
          stopDate: op.stopDate,
          startTime: op.startTime,
          stopTime: op.stopTime,
          weekdays: [...op.weekdays],
          createdAt: now,
          updatedAt: now,
          deviceCount: 0,
          allowedCount: 0,
        });
        break;
      }
      case 'group.update': {
        groups = groups.map((g) => {
          if (g.id !== op.id) return g;
          return {
            ...g,
            ...(op.patch.name !== undefined ? { name: op.patch.name } : {}),
            ...(op.patch.description !== undefined ? { description: op.patch.description } : {}),
            ...(op.patch.enabled !== undefined ? { enabled: op.patch.enabled } : {}),
            ...(op.patch.startDate !== undefined ? { startDate: op.patch.startDate } : {}),
            ...(op.patch.stopDate !== undefined ? { stopDate: op.patch.stopDate } : {}),
            ...(op.patch.startTime !== undefined ? { startTime: op.patch.startTime } : {}),
            ...(op.patch.stopTime !== undefined ? { stopTime: op.patch.stopTime } : {}),
            ...(op.patch.weekdays !== undefined ? { weekdays: [...op.patch.weekdays] } : {}),
            updatedAt: now,
          };
        });
        break;
      }
      case 'group.delete': {
        groups = groups.filter((g) => g.id !== op.id);
        devices = devices.map((d) =>
          d.groupId === op.id ? { ...d, groupId: null, groupName: null } : d
        );
        break;
      }
      case 'device.create': {
        devices.push({
          id: op.clientId,
          mac: op.mac,
          name: op.name,
          enabled: op.enabled,
          groupId: op.groupId,
          groupName: null,
          createdAt: now,
          updatedAt: now,
        });
        break;
      }
      case 'device.update': {
        devices = devices.map((d) => {
          if (d.id !== op.id) return d;
          return {
            ...d,
            ...(op.patch.mac !== undefined ? { mac: op.patch.mac } : {}),
            ...(op.patch.name !== undefined ? { name: op.patch.name } : {}),
            ...(op.patch.enabled !== undefined ? { enabled: op.patch.enabled } : {}),
            ...(op.patch.groupId !== undefined ? { groupId: op.patch.groupId } : {}),
            updatedAt: now,
          };
        });
        break;
      }
      case 'device.delete': {
        devices = devices.filter((d) => d.id !== op.id);
        break;
      }
      case 'settings.update': {
        if (settings) {
          const nextMode =
            op.patch.allowAllMode !== undefined ? op.patch.allowAllMode : settings.allowAllMode;
          let nextUntil = settings.allowAllUntil;
          let nextRole = settings.allowAllSetByRole;
          if (op.patch.allowAllMode === false) {
            nextUntil = null;
            nextRole = null;
          } else if (op.patch.allowAllDuration != null) {
            nextUntil = null;
          } else if (op.patch.allowAllUntil !== undefined) {
            nextUntil = op.patch.allowAllUntil;
          }
          settings = {
            ...settings,
            ...(op.patch.baseFirewallTemplate !== undefined
              ? { baseFirewallTemplate: op.patch.baseFirewallTemplate }
              : {}),
            allowAllMode: nextMode,
            allowAllUntil: nextUntil,
            allowAllSetByRole: nextRole,
            updatedAt: now,
          };
        }
        break;
      }
    }
  }

  const counted = recomputeCounts(groups, devices);
  return {
    groups: counted.groups,
    devices: counted.devices,
    settings,
  };
}

export function buildMergedLocalState(
  base: LocalDraftBaseState,
  history: LocalDraftAction[],
  cursor: number
): MergedLocalState {
  const safeCursor = Math.max(0, Math.min(cursor, history.length));
  const activeHistory = history.slice(0, safeCursor);
  const activeOps = activeHistory.flatMap((item) => item.ops);

  const sourceGroups = base.groups.length > 0 ? base.groups : (base.dashboard?.groups ?? []);
  const sourceDevices = base.devices;

  const { groups, devices, settings } = applyOpsToSnapshot(
    sourceGroups,
    sourceDevices,
    base.settings,
    activeOps
  );

  // Determine Allow All Mode state & pending timer even before Settings is visited
  let effectiveAllowAllMode = settings?.allowAllMode ?? base.serverAllowAllMode;
  let effectiveAllowAllUntil = base.serverAllowAllUntil;
  let effectiveAllowAllSetByRole = base.serverAllowAllSetByRole;
  let pendingAllowAllDuration: AllowAllDurationSpec | null = null;
  for (const op of activeOps) {
    if (op.kind === 'settings.update') {
      if (op.patch.allowAllMode !== undefined) {
        effectiveAllowAllMode = op.patch.allowAllMode;
      }
      if (op.patch.allowAllMode === false) {
        effectiveAllowAllUntil = null;
        effectiveAllowAllSetByRole = null;
        pendingAllowAllDuration = null;
      } else if (op.patch.allowAllDuration !== undefined) {
        pendingAllowAllDuration = op.patch.allowAllDuration ?? null;
        if (op.patch.allowAllDuration != null) {
          effectiveAllowAllUntil = null;
        }
      } else if (op.patch.allowAllUntil !== undefined) {
        effectiveAllowAllUntil = op.patch.allowAllUntil;
        pendingAllowAllDuration = null;
      }
    }
  }

  // If full device list has not been loaded yet (e.g. user is still on Dashboard),
  // synthesize placeholder allowed MACs from group.allowedCount so toggling an active group
  // accurately detects firewall diff before /devices is opened.
  const devicesForDiffBase: Device[] = base.devicesLoaded
    ? sourceDevices
    : sourceGroups.flatMap((g, gIdx) =>
        (g.allowedCount ?? 0) > 0
          ? [
              {
                id: `placeholder_${g.id}`,
                mac: `00:00:00:00:${(gIdx >> 8).toString(16).padStart(2, '0')}:${(gIdx & 0xff).toString(16).padStart(2, '0')}`,
                name: `placeholder_${g.id}`,
                enabled: true,
                groupId: g.id,
                createdAt: '',
                updatedAt: '',
              },
            ]
          : []
      );
  const devicesForDiffEffective: Device[] = base.devicesLoaded
    ? devices
    : applyOpsToSnapshot(sourceGroups, devicesForDiffBase, base.settings, activeOps).devices;

  // Check whether rendered firewall/ethers changed relative to base state (or published snapshot)
  const templateForDiff = base.settings?.baseFirewallTemplate ?? '';
  const effectiveTemplateForDiff = settings?.baseFirewallTemplate ?? templateForDiff;

  const baseFw = generateFirewall({
    baseFirewallTemplate: templateForDiff,
    groups: sourceGroups,
    devices: devicesForDiffBase,
    allowAllMode: base.serverAllowAllMode,
  });
  const baseEth = generateEthers(devicesForDiffBase);

  const effectiveFwForDiff = generateFirewall({
    baseFirewallTemplate: effectiveTemplateForDiff,
    groups,
    devices: devicesForDiffEffective,
    allowAllMode: effectiveAllowAllMode,
  });
  const effectiveEth = generateEthers(devicesForDiffEffective);

  let configPreview: ConfigPreviewResponse | null = null;
  if (base.settings) {
    const fullFw = base.devicesLoaded
      ? effectiveFwForDiff
      : generateFirewall({
          baseFirewallTemplate: settings?.baseFirewallTemplate ?? base.settings.baseFirewallTemplate,
          groups,
          devices,
          allowAllMode: effectiveAllowAllMode,
        });
    const textChanged = !base.published
      ? true
      : base.devicesLoaded
        ? fullFw !== base.published.firewallText || effectiveEth !== base.published.ethersText
        : baseFw !== effectiveFwForDiff || baseEth !== effectiveEth;
    const hasDiffAgainstPublished =
      !base.published || (activeOps.length > 0 && textChanged);
    const fullHash =
      activeOps.length === 0 && base.published
        ? base.published.hash
        : computeConfigHash(fullFw, effectiveEth);
    configPreview = {
      draft: {
        firewallText:
          activeOps.length === 0 && base.published ? base.published.firewallText : fullFw,
        ethersText:
          activeOps.length === 0 && base.published ? base.published.ethersText : effectiveEth,
        hash: fullHash,
      },
      published: base.published,
      hasChanges: hasDiffAgainstPublished,
      allowAllMode: effectiveAllowAllMode,
    };
  }

  const hasAllowAllMetaChange =
    effectiveAllowAllMode !== base.serverAllowAllMode ||
    effectiveAllowAllUntil !== base.serverAllowAllUntil ||
    pendingAllowAllDuration !== null;

  // Publish button activates when firewall/ethers output OR Allow All timer metadata changes
  const hasPublishableChanges =
    activeOps.length > 0 &&
    ((configPreview && base.published
      ? configPreview.hasChanges
      : baseFw !== effectiveFwForDiff || baseEth !== effectiveEth) ||
      hasAllowAllMetaChange);

  const canUndo = safeCursor > 0;
  const canRedo = safeCursor < history.length;
  const undoAction = canUndo ? history[safeCursor - 1] : null;
  const redoAction = canRedo ? history[safeCursor] : null;

  const draftState: DraftStateSummary = {
    hasUnpublishedChanges: hasPublishableChanges,
    canUndo,
    canRedo,
    undoSummary: undoAction?.summary ?? null,
    redoSummary: redoAction?.summary ?? null,
    undoBlockedReason: null,
    redoBlockedReason: null,
    pendingActionCount: safeCursor,
    latestPublishedVersion: base.latestPublishedVersion,
    latestPublishedHash: base.latestPublishedHash,
    routerAppliedVersion: base.routerAppliedVersion,
    routerOnline: base.routerOnline,
    allowAllMode: effectiveAllowAllMode,
    allowAllUntil: effectiveAllowAllUntil,
    allowAllSetByRole: effectiveAllowAllSetByRole,
  };

  let dashboard: DashboardResponse | null = null;
  if (base.dashboard) {
    const useDeviceStats = base.devicesLoaded;
    const totalDevices = useDeviceStats
      ? devices.length
      : base.dashboard.stats.totalDevices;
    const allowedDevices = useDeviceStats
      ? devices.filter((d) => d.enabled).length
      : base.dashboard.stats.allowedDevices;
    const blockedDevices = useDeviceStats
      ? devices.filter((d) => !d.enabled).length
      : base.dashboard.stats.blockedDevices;
    const ungroupedCount = useDeviceStats
      ? devices.filter((d) => d.groupId === null).length
      : base.dashboard.stats.ungroupedCount;

    const mergedGroups =
      base.devicesLoaded || sourceGroups.length === 0
        ? groups
        : groups.map((g) => {
            const orig = sourceGroups.find((sg) => sg.id === g.id);
            return orig
              ? { ...g, deviceCount: orig.deviceCount, allowedCount: orig.allowedCount }
              : g;
          });

    dashboard = {
      ...base.dashboard,
      groups: mergedGroups,
      stats: {
        totalDevices,
        allowedDevices,
        blockedDevices,
        totalGroups: mergedGroups.length,
        activeGroups: mergedGroups.filter((g) => g.enabled).length,
        ungroupedCount,
      },
      draftState,
    };
  }

  const draftActions: DraftActionListItem[] = [...history].reverse().map((item, revIdx) => {
    const origIdx = history.length - 1 - revIdx;
    const undone = origIdx >= safeCursor;
    return {
      id: item.id,
      seq: item.seq,
      actorId: null,
      actorName: item.actorName,
      actorLabel: item.actorName,
      actionType: item.ops[0]?.kind ?? 'local',
      summary: item.summary,
      undone,
      undoneByAdmin: false,
      canUndo: !undone && origIdx === safeCursor - 1,
      canRedo: undone && origIdx === safeCursor,
      blockedReason: null,
      createdAt: item.createdAt,
    };
  });

  return {
    groups,
    devices,
    devicesLoaded: base.devicesLoaded,
    settings,
    dashboard,
    draftState,
    draftActions,
    activeOps,
    configPreview,
    pendingAllowAllDuration,
    hasAnyLocalEdits: history.length > 0,
    hasPublishableChanges,
  };
}

export function createLocalDraftAction(
  summary: string,
  actorName: string,
  ops: ClientPublishOp[]
): LocalDraftAction {
  return {
    id: newLocalId('local_act'),
    seq: nextLocalSeq++,
    summary,
    actorName,
    createdAt: new Date().toISOString(),
    ops,
  };
}

export function normalizePublishOpsForRequest(ops: ClientPublishOp[]): ClientPublishOp[] {
  // Drop local-created entities (devices & groups) that were deleted in the same local session
  const createdDeviceIds = new Set<string>();
  const deletedCreatedDeviceIds = new Set<string>();
  const createdGroupIds = new Set<string>();
  const deletedCreatedGroupIds = new Set<string>();

  for (const op of ops) {
    if (op.kind === 'device.create') createdDeviceIds.add(op.clientId);
    if (op.kind === 'device.delete' && createdDeviceIds.has(op.id)) {
      deletedCreatedDeviceIds.add(op.id);
    }
    if (op.kind === 'group.create') createdGroupIds.add(op.clientId);
    if (op.kind === 'group.delete' && createdGroupIds.has(op.id)) {
      deletedCreatedGroupIds.add(op.id);
    }
  }

  const result: ClientPublishOp[] = [];
  for (const op of ops) {
    if (op.kind === 'device.create' && deletedCreatedDeviceIds.has(op.clientId)) continue;
    if (op.kind === 'device.update' && deletedCreatedDeviceIds.has(op.id)) continue;
    if (op.kind === 'device.delete' && deletedCreatedDeviceIds.has(op.id)) continue;
    if (op.kind === 'group.create' && deletedCreatedGroupIds.has(op.clientId)) continue;
    if (op.kind === 'group.update' && deletedCreatedGroupIds.has(op.id)) continue;
    if (op.kind === 'group.delete' && deletedCreatedGroupIds.has(op.id)) continue;

    if (op.kind === 'device.create' && op.groupId && deletedCreatedGroupIds.has(op.groupId)) {
      result.push({ ...op, groupId: null });
      continue;
    }
    if (
      op.kind === 'device.update' &&
      op.patch.groupId &&
      deletedCreatedGroupIds.has(op.patch.groupId)
    ) {
      result.push({ ...op, patch: { ...op.patch, groupId: null } });
      continue;
    }
    result.push(op);
  }
  return result;
}

export type { Weekday };
