import { useEffect } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { canViewConfigPreview } from '../../lib/rbac';
import { PreviewPage } from '../../pages/PreviewPage';

export const Route = createFileRoute('/_authed/preview')({
  beforeLoad: ({ context }) => {
    if (!canViewConfigPreview(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  loader: async () => {
    try {
      const [preview, versionsRes, devicesRes, settingsRes] = await Promise.all([
        api.getConfigPreview(),
        api.getConfigVersions(),
        api.getDevices({ includeGroups: true }),
        api.getAdminSettings(),
      ]);
      updateDraftStateSnapshot(preview.draftState);

      let previousPublished = null;
      if (!preview.hasChanges && preview.published) {
        const prevMeta = versionsRes.versions.find(
          (v) => v.version < preview.published!.version
        );
        if (prevMeta) {
          const prevRes = await api.getConfigVersion(prevMeta.version);
          previousPublished = prevRes.version;
        }
      }

      return {
        preview,
        versions: versionsRes.versions,
        previousPublished,
        groups: devicesRes.groups ?? [],
        devices: devicesRes.devices,
        settings: settingsRes.settings,
      };
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: () => <div className="h-96 rounded-2xl card-surface animate-pulse" />,
  component: PreviewRouteComponent,
});

function PreviewRouteComponent() {
  const { preview, versions, previousPublished, groups, devices, settings } =
    Route.useLoaderData();
  const {
    account,
    draftState,
    mergedState,
    ingestServerBase,
    busyAction,
    onPublish,
    onApplyConfigVersion,
    notify,
  } = useAppContext();

  useEffect(() => {
    ingestServerBase({
      published: preview.published,
      groups,
      devices,
      devicesLoaded: true,
      settings,
      latestPublishedVersion: preview.draftState.latestPublishedVersion,
      latestPublishedHash: preview.draftState.latestPublishedHash,
      routerAppliedVersion: preview.draftState.routerAppliedVersion,
      routerOnline: preview.draftState.routerOnline,
      serverAllowAllMode: settings.allowAllMode,
      serverAllowAllUntil: settings.allowAllUntil,
      serverAllowAllSetByRole: settings.allowAllSetByRole,
    });
  }, [devices, groups, ingestServerBase, preview, settings]);

  if (!account) return null;

  return (
    <PreviewPage
      account={account}
      data={mergedState.configPreview ?? preview}
      versions={versions}
      previousPublished={previousPublished}
      draftState={draftState}
      busyAction={busyAction}
      onPublish={onPublish}
      onApplyVersion={onApplyConfigVersion}
      onNotify={notify}
    />
  );
}
