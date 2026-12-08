import { useEffect } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { canAccessSettings, isAdmin } from '../../lib/rbac';
import { SettingsPage } from '../../pages/SettingsPage';

export const Route = createFileRoute('/_authed/settings')({
  beforeLoad: ({ context }) => {
    if (!canAccessSettings(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  loader: async ({ context }) => {
    try {
      if (isAdmin(context.account)) {
        const [accRes, setRes] = await Promise.all([
          api.getAdminAccounts(),
          api.getAdminSettings(),
        ]);
        updateDraftStateSnapshot(setRes.draftState);
        return {
          isAdminView: true as const,
          accounts: accRes.accounts,
          groups: accRes.groups,
          settings: setRes.settings,
          accessControl: {
            allowAllMode: setRes.settings.allowAllMode,
            allowAllUntil: setRes.settings.allowAllUntil,
            allowAllSetByRole: setRes.settings.allowAllSetByRole,
          },
          draftState: setRes.draftState,
        };
      }
      const res = await api.getAccessControlSettings();
      updateDraftStateSnapshot(res.draftState);
      return {
        isAdminView: false as const,
        accounts: [],
        groups: [],
        settings: null,
        accessControl: res.accessControl,
        draftState: res.draftState,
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
      settings: data.settings ?? undefined,
      groups: data.isAdminView && !mergedState.devicesLoaded ? data.groups : undefined,
      latestPublishedVersion: data.draftState.latestPublishedVersion,
      latestPublishedHash: data.draftState.latestPublishedHash,
      routerAppliedVersion: data.draftState.routerAppliedVersion,
      routerOnline: data.draftState.routerOnline,
      serverAllowAllMode: data.accessControl.allowAllMode,
      serverAllowAllUntil: data.accessControl.allowAllUntil,
      serverAllowAllSetByRole: data.accessControl.allowAllSetByRole,
    });
  }, [data, ingestServerBase, mergedState.devicesLoaded]);

  if (!account) return null;

  const effectiveSettings = data.isAdminView
    ? (mergedState.settings ?? data.settings)
    : null;
  const effectiveGroups =
    mergedState.groups.length > 0 || mergedState.hasAnyLocalEdits
      ? mergedState.groups
      : data.groups;
  const effectiveAccessControl = {
    allowAllMode: mergedState.hasAnyLocalEdits
      ? mergedState.draftState.allowAllMode
      : data.accessControl.allowAllMode,
    allowAllUntil: mergedState.hasAnyLocalEdits
      ? (mergedState.draftState.allowAllUntil ?? null)
      : data.accessControl.allowAllUntil,
    allowAllSetByRole: mergedState.hasAnyLocalEdits
      ? (mergedState.draftState.allowAllSetByRole ?? null)
      : data.accessControl.allowAllSetByRole,
  };

  return (
    <SettingsPage
      currentAccount={account}
      accounts={data.accounts}
      groups={effectiveGroups}
      settings={effectiveSettings}
      accessControl={effectiveAccessControl}
      pendingAllowAllDuration={mergedState.pendingAllowAllDuration}
      onStageAction={stageDraftAction}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
