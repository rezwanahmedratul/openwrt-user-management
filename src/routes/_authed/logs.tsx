import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import { handleLoaderError, useAppContext } from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { LogsPage } from '../../pages/LogsPage';

export interface LogsSearch {
  targetType?: string;
  search?: string;
}

export const Route = createFileRoute('/_authed/logs')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  validateSearch: (search: Record<string, unknown>): LogsSearch => ({
    targetType:
      typeof search.targetType === 'string' && search.targetType !== 'ALL'
        ? search.targetType
        : undefined,
    search: typeof search.search === 'string' && search.search ? search.search : undefined,
  }),
  loaderDeps: ({ search }) => ({
    targetType: search.targetType ?? 'ALL',
    search: search.search ?? '',
  }),
  staleTime: 15_000,
  loader: async ({ deps }) => {
    try {
      return await api.getAdminLogs({
        limit: 100,
        targetType: deps.targetType,
        search: deps.search,
      });
    } catch (err) {
      handleLoaderError(err);
    }
  },
  pendingComponent: () => <div className="h-80 rounded-2xl card-surface animate-pulse" />,
  component: LogsRouteComponent,
});

function LogsRouteComponent() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { notify } = useAppContext();

  return (
    <LogsPage
      data={data}
      targetType={search.targetType ?? 'ALL'}
      search={search.search ?? ''}
      onFilterChange={(next) => {
        void navigate({
          search: {
            targetType:
              next.targetType && next.targetType !== 'ALL' ? next.targetType : undefined,
            search: next.search?.trim() ? next.search : undefined,
          },
          replace: true,
        });
      }}
      onNotify={notify}
    />
  );
}
