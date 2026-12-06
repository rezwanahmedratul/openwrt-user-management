import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { DashboardPage } from '../../pages/DashboardPage';

export const Route = createFileRoute('/_authed/')({
  staleTime: 15_000,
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
  const { account, setDraftState, notify, invalidateRoutes } = useAppContext();

  if (!account) return null;

  return (
    <DashboardPage
      account={account}
      initialData={data}
      onDraftStateChange={setDraftState}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
