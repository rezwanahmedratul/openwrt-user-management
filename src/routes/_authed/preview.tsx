import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { PreviewPage } from '../../pages/PreviewPage';

export const Route = createFileRoute('/_authed/preview')({
  staleTime: 15_000,
  loader: async () => {
    try {
      const [preview, versionsRes] = await Promise.all([
        api.getConfigPreview(),
        api.getConfigVersions(),
      ]);
      updateDraftStateSnapshot(preview.draftState);
      return {
        preview,
        versions: versionsRes.versions,
      };
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: () => <div className="h-96 rounded-2xl card-surface animate-pulse" />,
  component: PreviewRouteComponent,
});

function PreviewRouteComponent() {
  const { preview, versions } = Route.useLoaderData();
  const { account, draftState, busyAction, onPublish, onApplyConfigVersion, notify } =
    useAppContext();

  if (!account) return null;

  return (
    <PreviewPage
      account={account}
      data={preview}
      versions={versions}
      draftState={draftState}
      busyAction={busyAction}
      onPublish={onPublish}
      onApplyVersion={onApplyConfigVersion}
      onNotify={notify}
    />
  );
}
