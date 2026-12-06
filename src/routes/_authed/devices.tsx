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
  staleTime: 15_000,
  loader: async () => {
    try {
      const [gRes, dRes] = await Promise.all([api.getGroups(), api.getDevices()]);
      updateDraftStateSnapshot(dRes.draftState);
      return {
        groups: gRes.groups,
        devices: dRes.devices,
        draftState: dRes.draftState,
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
  const { account, setDraftState, notify, invalidateRoutes } = useAppContext();

  if (!account) return null;

  return (
    <DevicesPage
      account={account}
      initialGroups={data.groups}
      initialDevices={data.devices}
      initialGroupFilter={search.groupId ?? 'ALL'}
      initialStatusFilter={search.status ?? 'all'}
      initialSearch={search.q ?? ''}
      onDraftStateChange={setDraftState}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
