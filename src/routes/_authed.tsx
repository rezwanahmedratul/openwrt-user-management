import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppShell } from '../components/AppShell';
import { ensureSessionBooted, useAppContext } from '../lib/app-context';

export const Route = createFileRoute('/_authed')({
  beforeLoad: async () => {
    const session = await ensureSessionBooted();
    if (!session.account) {
      throw redirect({ to: '/login', replace: true });
    }
    return { account: session.account };
  },
  pendingComponent: AuthedPendingShell,
  component: AuthedLayout,
});

function AuthedPendingShell() {
  return (
    <div
      role="status"
      aria-label="Loading application"
      className="min-h-screen bg-canvas text-ink flex items-center justify-center"
    >
      <div className="h-5 w-5 rounded-full border-2 border-hairline-strong border-t-ink animate-spin" />
    </div>
  );
}

function AuthedLayout() {
  const {
    account,
    draftState,
    draftActions,
    hasAnyLocalEdits,
    theme,
    toggleTheme,
    onUndo,
    onRedo,
    onDiscardDraft,
    onPublish,
    busyAction,
    toast,
    dismissToast,
  } = useAppContext();

  if (!account) {
    return null;
  }

  return (
    <AppShell
      account={account}
      draftState={draftState}
      draftActions={draftActions}
      hasAnyLocalEdits={hasAnyLocalEdits}
      theme={theme}
      onToggleTheme={toggleTheme}
      onUndo={onUndo}
      onRedo={onRedo}
      onDiscardDraft={onDiscardDraft}
      onPublish={onPublish}
      busyAction={busyAction}
      toast={toast}
      onDismissToast={dismissToast}
    >
      <Outlet />
    </AppShell>
  );
}
