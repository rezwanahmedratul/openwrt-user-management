import { useEffect } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { DevicesPage } from '../../pages/DevicesPage';

export interface DevicesSearch {
  groupId?: string;
  status?: 'all' | 'allowed' | 'blocked';
  q?: string;
}

export const Route = createFileRoute('/_authed/devices')({
  validateSearch: (search: Record<string, unknown>): DevicesSearch => {
    const groupId =
      typeof search.groupId === 'string' && search.groupId.trim()
        ? search.groupId.trim()
        : undefined;
    const rawStatus = typeof search.status === 'string' ? search.status : undefined;
    const status =
      rawStatus === 'allowed' || rawStatus === 'blocked' || rawStatus === 'all'
        ? rawStatus
        : undefined;
    const q = typeof search.q === 'string' && search.q ? search.q : undefined;
    return { groupId, status, q };
  },
  loader: async () => {
    try {
      const res = await api.getDevices({ includeGroups: true });
      updateDraftStateSnapshot(res.draftState);
      return {
        groups: res.groups ?? [],
        devices: res.devices,
        draftState: res.draftState,
      };
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: DevicesSkeleton,
  component: DevicesRouteComponent,
});

function DevicesSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-2xl card-surface animate-pulse" />
        ))}
      </div>
      <div className="h-80 rounded-2xl card-surface animate-pulse" />
    </div>
  );
}

function DevicesRouteComponent() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const { account, mergedState, ingestServerBase, stageDraftAction, notify } = useAppContext();

  useEffect(() => {
    ingestServerBase({
      groups: data.groups,
      devices: data.devices,
      devicesLoaded: true,
      latestPublishedVersion: data.draftState.latestPublishedVersion,
      latestPublishedHash: data.draftState.latestPublishedHash,
      routerAppliedVersion: data.draftState.routerAppliedVersion,
      routerOnline: data.draftState.routerOnline,
      serverAllowAllMode: data.draftState.allowAllMode,
      serverAllowAllUntil: data.draftState.allowAllUntil ?? null,
      serverAllowAllSetByRole: data.draftState.allowAllSetByRole ?? null,
    });
  }, [data, ingestServerBase]);

  if (!account) return null;

  const groups = mergedState.devicesLoaded || mergedState.hasAnyLocalEdits ? mergedState.groups : data.groups;
  const devices = mergedState.devicesLoaded || mergedState.hasAnyLocalEdits ? mergedState.devices : data.devices;

  return (
    <DevicesPage
      account={account}
      groups={groups}
      devices={devices}
      initialGroupFilter={search.groupId ?? 'ALL'}
      initialStatusFilter={search.status ?? 'all'}
      initialSearch={search.q ?? ''}
      onStageAction={stageDraftAction}
      onNotify={notify}
    />
  );
}
