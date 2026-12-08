import { useEffect } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { SettingsPage } from '../../pages/SettingsPage';

export const Route = createFileRoute('/_authed/settings')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  loader: async () => {
    try {
      const [accRes, setRes] = await Promise.all([
        api.getAdminAccounts(),
        api.getAdminSettings(),
      ]);
      updateDraftStateSnapshot(setRes.draftState);
      return {
        accounts: accRes.accounts,
        groups: accRes.groups,
        settings: setRes.settings,
        draftState: setRes.draftState,
      };
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: SettingsSkeleton,
  component: SettingsRouteComponent,
});

function SettingsSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-24 rounded-2xl card-surface animate-pulse" />
      <div className="h-80 rounded-2xl card-surface animate-pulse" />
    </div>
  );
}

function SettingsRouteComponent() {
  const data = Route.useLoaderData();
  const { account, mergedState, ingestServerBase, stageDraftAction, notify, invalidateRoutes } =
    useAppContext();

  useEffect(() => {
    ingestServerBase({
      settings: data.settings,
      groups: mergedState.devicesLoaded ? undefined : data.groups,
      latestPublishedVersion: data.draftState.latestPublishedVersion,
      latestPublishedHash: data.draftState.latestPublishedHash,
      routerAppliedVersion: data.draftState.routerAppliedVersion,
      routerOnline: data.draftState.routerOnline,
      serverAllowAllMode: data.settings.allowAllMode,
    });
  }, [data, ingestServerBase, mergedState.devicesLoaded]);

  if (!account) return null;

  const effectiveSettings = mergedState.settings ?? data.settings;
  const effectiveGroups =
    mergedState.groups.length > 0 || mergedState.hasAnyLocalEdits
      ? mergedState.groups
      : data.groups;

  return (
    <SettingsPage
      currentAccount={account}
      accounts={data.accounts}
      groups={effectiveGroups}
      settings={effectiveSettings}
      onStageAction={stageDraftAction}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
