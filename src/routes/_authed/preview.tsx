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
      const [preview, versionsRes] = await Promise.all([
        api.getConfigPreview(),
        api.getConfigVersions(),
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
      };
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: () => <div className="h-96 rounded-2xl card-surface animate-pulse" />,
  component: PreviewRouteComponent,
});

function PreviewRouteComponent() {
  const { preview, versions, previousPublished } = Route.useLoaderData();
  const { account, draftState, busyAction, onPublish, onApplyConfigVersion, notify } =
    useAppContext();

  if (!account) return null;

  return (
    <PreviewPage
      account={account}
      data={preview}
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
