import { useCallback } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import { handleLoaderError, useAppContext } from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { LogsPage } from '../../pages/LogsPage';

const ALLOWED_LIMITS = [10, 25, 50, 100] as const;
const DEFAULT_LIMIT = 10;

export interface LogsSearch {
  targetType?: string;
  search?: string;
  limit?: number;
  page?: number;
}

export const Route = createFileRoute('/_authed/logs')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  validateSearch: (search: Record<string, unknown>): LogsSearch => {
    const parsedLimit = Number(search.limit);
    const limit = (ALLOWED_LIMITS as readonly number[]).includes(parsedLimit) && parsedLimit !== DEFAULT_LIMIT
      ? parsedLimit
      : undefined;
    const parsedPage = Number(search.page);
    const page = Number.isInteger(parsedPage) && parsedPage > 1 ? parsedPage : undefined;
    return {
      targetType:
        typeof search.targetType === 'string' && search.targetType !== 'ALL'
          ? search.targetType
          : undefined,
      search: typeof search.search === 'string' && search.search ? search.search : undefined,
      limit,
      page,
    };
  },
  loaderDeps: ({ search }) => ({
    targetType: search.targetType ?? 'ALL',
    search: search.search ?? '',
    limit: search.limit ?? DEFAULT_LIMIT,
    page: search.page ?? 1,
  }),
  loader: async ({ deps }) => {
    try {
      return await api.getAdminLogs({
        limit: deps.limit,
        offset: (deps.page - 1) * deps.limit,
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

  const limit = search.limit ?? DEFAULT_LIMIT;
  const page = search.page ?? 1;

  const handleFilterChange = useCallback(
    (next: { targetType?: string; search?: string; limit?: number; page?: number }) => {
      const nextLimit = next.limit ?? limit;
      const nextPage = next.page ?? 1;
      void navigate({
        search: {
          targetType:
            next.targetType && next.targetType !== 'ALL' ? next.targetType : undefined,
          search: next.search?.trim() ? next.search : undefined,
          limit: nextLimit !== DEFAULT_LIMIT ? nextLimit : undefined,
          page: nextPage > 1 ? nextPage : undefined,
        },
        replace: true,
      });
    },
    [limit, navigate]
  );

  return (
    <LogsPage
      data={data}
      targetType={search.targetType ?? 'ALL'}
      search={search.search ?? ''}
      limit={limit}
      page={page}
      onFilterChange={handleFilterChange}
      onNotify={notify}
    />
  );
}
