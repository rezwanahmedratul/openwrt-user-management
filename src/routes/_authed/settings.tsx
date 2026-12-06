import { createFileRoute, redirect } from '@tanstack/react-router';
import { api } from '../../lib/api-client';
import {
  handleLoaderError,
  updateDraftStateSnapshot,
  useAppContext,
} from '../../lib/app-context';
import { isAdmin } from '../../lib/rbac';
import { SettingsPage } from '../../pages/SettingsPage';

export const Route = createFileRoute('/_authed/settings')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.account)) {
      throw redirect({ to: '/', replace: true });
    }
  },
  staleTime: 15_000,
  loader: async () => {
    try {
      const [accRes, setRes] = await Promise.all([
        api.getAdminAccounts(),
        api.getAdminSettings(),
      ]);
      updateDraftStateSnapshot(setRes.draftState);
      return {
        accounts: accRes.accounts,
        groups: accRes.groups,
        settings: setRes.settings,
        draftState: setRes.draftState,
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
  const { account, setDraftState, notify, invalidateRoutes } = useAppContext();

  if (!account) return null;

  return (
    <SettingsPage
      currentAccount={account}
      initialData={data}
      onDraftStateChange={setDraftState}
      onNotify={notify}
      onInvalidate={invalidateRoutes}
    />
  );
}
