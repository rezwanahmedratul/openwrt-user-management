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
      const res = await api.getConfigPreview();
      updateDraftStateSnapshot(res.draftState);
      return res;
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: () => <div className="h-96 rounded-2xl card-surface animate-pulse" />,
  component: PreviewRouteComponent,
});

function PreviewRouteComponent() {
  const data = Route.useLoaderData();
  const { account, onPublish, notify } = useAppContext();

  if (!account) return null;

  return (
    <PreviewPage
      account={account}
      data={data}
      onPublish={onPublish}
      onNotify={notify}
    />
  );
}
