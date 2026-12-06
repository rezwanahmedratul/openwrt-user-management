import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import { handleLoaderError, useAppContext } from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { RouterPage } from '../../pages/RouterPage';

export const Route = createFileRoute('/_authed/router')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  staleTime: 5_000,
  loader: async () => {
    try {
      return await api.getAdminRouter();
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: RouterSkeleton,
  component: RouterRouteComponent,
});

function RouterSkeleton() {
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

function RouterRouteComponent() {
  const data = Route.useLoaderData();
  const { setDraftState, notify, invalidateRoutes } = useAppContext();

  return (
    <RouterPage
      initialData={data}
      onDraftStateChange={setDraftState}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
