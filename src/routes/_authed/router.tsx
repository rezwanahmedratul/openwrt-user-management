import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import { handleLoaderError, useAppContext } from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { RouterPage } from '../../pages/RouterPage';

const ALLOWED_LIMITS = [5, 10, 25, 50] as const;
const DEFAULT_LIMIT = 10;

export interface RouterSearch {
  limit?: number;
  page?: number;
}

export const Route = createFileRoute('/_authed/router')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  validateSearch: (search: Record<string, unknown>): RouterSearch => {
    const parsedLimit = Number(search.limit);
    const limit =
      (ALLOWED_LIMITS as readonly number[]).includes(parsedLimit) &&
      parsedLimit !== DEFAULT_LIMIT
        ? parsedLimit
        : undefined;
    const parsedPage = Number(search.page);
    const page = Number.isInteger(parsedPage) && parsedPage > 1 ? parsedPage : undefined;
    return { limit, page };
  },
  loaderDeps: ({ search }) => ({
    limit: search.limit ?? DEFAULT_LIMIT,
    page: search.page ?? 1,
  }),
  staleTime: 5_000,
  loader: async ({ deps }) => {
    try {
      return await api.getAdminRouter({
        limit: deps.limit,
        offset: (deps.page - 1) * deps.limit,
      });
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
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { setDraftState, notify, invalidateRoutes } = useAppContext();

  const limit = search.limit ?? DEFAULT_LIMIT;
  const page = search.page ?? 1;

  return (
    <RouterPage
      initialData={data}
      limit={limit}
      page={page}
      onPaginationChange={(next) => {
        const nextLimit = next.limit ?? limit;
        const nextPage = next.page ?? 1;
        void navigate({
          search: {
            limit: nextLimit !== DEFAULT_LIMIT ? nextLimit : undefined,
            page: nextPage > 1 ? nextPage : undefined,
          },
          replace: true,
        });
      }}
      onDraftStateChange={setDraftState}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
