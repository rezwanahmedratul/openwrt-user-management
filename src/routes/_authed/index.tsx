import { useEffect } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { DashboardPage } from '../../pages/DashboardPage';

export const Route = createFileRoute('/_authed/')({
  loader: async () => {
    try {
      const res = await api.getDashboard();
      updateDraftStateSnapshot(res.draftState);
      return res;
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: DashboardSkeleton,
  component: DashboardRouteComponent,
});

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-2xl card-surface animate-pulse" />
        ))}
      </div>
      <div className="h-72 rounded-2xl card-surface animate-pulse" />
    </div>
  );
}

function DashboardRouteComponent() {
  const data = Route.useLoaderData();
  const { account, mergedState, ingestServerBase, stageDraftAction, notify } = useAppContext();

  useEffect(() => {
    ingestServerBase({
      dashboard: data,
      groups: mergedState.devicesLoaded ? undefined : data.groups,
      latestPublishedVersion: data.draftState.latestPublishedVersion,
      latestPublishedHash: data.draftState.latestPublishedHash,
      routerAppliedVersion: data.draftState.routerAppliedVersion,
      routerOnline: data.draftState.routerOnline,
      serverAllowAllMode: data.draftState.allowAllMode,
      serverAllowAllUntil: data.draftState.allowAllUntil ?? null,
      serverAllowAllSetByRole: data.draftState.allowAllSetByRole ?? null,
    });
  }, [data, ingestServerBase, mergedState.devicesLoaded]);

  if (!account) return null;

  return (
    <DashboardPage
      account={account}
      data={mergedState.dashboard ?? data}
      onStageAction={stageDraftAction}
      onNotify={notify}
    />
  );
}
