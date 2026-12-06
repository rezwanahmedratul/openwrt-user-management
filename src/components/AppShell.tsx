import React, { useState } from 'react';
import {
  Activity,
  FileDiff,
  LayoutGrid,
  Menu,
  Moon,
  Redo2,
  Router,
  ScrollText,
  Settings,
  ShieldAlert,
  Sun,
  Undo2,
  Upload,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { canPublish, isAdmin } from '../lib/rbac';
import type { Account, DraftStateSummary } from '../lib/types';

export type RouteKey =
  | 'dashboard'
  | 'devices'
  | 'preview'
  | 'router'
  | 'logs'
  | 'settings'
  | 'profile';

interface NavItem {
  key: RouteKey;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutGrid },
  { key: 'devices', label: 'Devices & Groups', shortLabel: 'Devices', icon: Wifi },
  { key: 'preview', label: 'Config Preview', shortLabel: 'Preview', icon: FileDiff },
  { key: 'router', label: 'Router & Syncs', shortLabel: 'Router', icon: Router, adminOnly: true },
  { key: 'logs', label: 'Admin Logs', shortLabel: 'Logs', icon: ScrollText, adminOnly: true },
  { key: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, adminOnly: true },
  { key: 'profile', label: 'Profile', shortLabel: 'Profile', icon: User },
];

interface AppShellProps {
  route: RouteKey;
  onNavigate: (route: RouteKey) => void;
  account: Account;
  draftState: DraftStateSummary;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onPublish: () => Promise<void>;
  busyAction: 'undo' | 'redo' | 'publish' | null;
  toast: { kind: 'info' | 'error'; message: string } | null;
  onDismissToast: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  account,
  draftState,
  theme,
  onToggleTheme,
  onUndo,
  onRedo,
  onPublish,
  busyAction,
  toast,
  onDismissToast,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const admin = isAdmin(account);
  const publishAllowed = canPublish(account);
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || admin);
  const currentItem = visibleItems.find((i) => i.key === route) ?? visibleItems[0];

  const primaryMobileItems: NavItem[] = admin
    ? [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[3], NAV_ITEMS[5]]
    : [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[6]];

  const syncUpToDate =
    draftState.routerAppliedVersion !== null &&
    draftState.routerAppliedVersion === draftState.latestPublishedVersion;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 border-r border-hairline bg-surface z-30">
        <div className="h-14 px-5 flex items-center justify-between border-b border-hairline">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="text-sm font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            OpenWrt Access
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-accent text-on-accent'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-hairline">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-surface-hover transition-colors"
          >
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink truncate">{account.name}</div>
              <div className="text-xs text-ink-subtle truncate">
                {account.role} · {account.email}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Tablet/Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] bg-surface border-r border-hairline flex flex-col h-full z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-hairline">
              <span className="text-sm font-semibold tracking-tight text-ink">OpenWrt Access</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="h-9 w-9 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile menu navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onNavigate(item.key);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? 'bg-accent text-on-accent'
                        : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-hairline flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink truncate">{account.name}</div>
                <div className="text-xs text-ink-subtle truncate">{account.role}</div>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-hairline text-ink-muted hover:text-ink"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Sticky Top Draft & Publish Bar */}
        <header className="sticky top-0 z-20 h-12 md:h-14 border-b border-hairline bg-surface/95 backdrop-blur-sm px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-9 w-9 -ml-1 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-ink truncate">
              {currentItem.label}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-hairline-strong">
              /
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-ink-muted whitespace-nowrap tabular-nums">
              <Activity className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              <span>
                v{draftState.latestPublishedVersion}
                {' · '}
                {draftState.routerOnline
                  ? syncUpToDate
                    ? 'Router synced'
                    : `Router on v${draftState.routerAppliedVersion ?? 0}`
                  : 'Router offline'}
              </span>
            </span>
            {draftState.hasUnpublishedChanges && (
              <span
                data-testid="unpublished-indicator"
                className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-status-warn whitespace-nowrap"
              >
                <span aria-hidden="true">·</span>
                <span>Unpublished changes</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={!draftState.canUndo || busyAction !== null}
              onClick={() => void onUndo()}
              title={draftState.undoSummary ? `Undo: ${draftState.undoSummary}` : 'Nothing to undo'}
              aria-label="Undo draft change"
              className="h-8 px-2 sm:px-2.5 inline-flex items-center gap-1.5 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:text-ink-subtle/60 disabled:bg-surface disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Undo</span>
            </button>

            <button
              type="button"
              disabled={!draftState.canRedo || busyAction !== null}
              onClick={() => void onRedo()}
              title={draftState.redoSummary ? `Redo: ${draftState.redoSummary}` : 'Nothing to redo'}
              aria-label="Redo draft change"
              className="h-8 px-2 sm:px-2.5 inline-flex items-center gap-1.5 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:text-ink-subtle/60 disabled:bg-surface disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Redo</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('preview')}
              className="hidden sm:inline-flex h-8 px-3 items-center gap-1.5 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0"
            >
              <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview Diff</span>
            </button>

            {publishAllowed && (
              <button
                type="button"
                disabled={!draftState.hasUnpublishedChanges || busyAction !== null}
                onClick={() => void onPublish()}
                className="h-8 px-3 sm:px-3.5 inline-flex items-center gap-1.5 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === 'publish' ? 'Publishing…' : 'Publish'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Allow All Mode Notice Strip */}
        {draftState.allowAllMode && (
          <div className="border-b border-hairline bg-surface-2 px-4 sm:px-6 py-2 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 text-status-warn font-medium">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Allow All Mode is active in draft — all LAN devices receive WAN forwarding regardless of allowlist rules.
              </span>
            </div>
            {admin && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-ink underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Manage
              </button>
            )}
          </div>
        )}

        {/* Mobile Compact Unpublished Banner */}
        {draftState.hasUnpublishedChanges && (
          <div className="md:hidden border-b border-hairline bg-surface-2 px-4 py-1.5 flex items-center justify-between text-xs">
            <span className="text-status-warn font-medium">Unpublished draft changes</span>
            <button
              type="button"
              onClick={() => onNavigate('preview')}
              className="text-ink underline underline-offset-4"
            >
              Inspect diff
            </button>
          </div>
        )}

        {/* Toast Feedback */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-18 lg:bottom-5 right-4 z-40 max-w-sm rounded-md border border-hairline-strong bg-surface px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
          >
            <span className={toast.kind === 'error' ? 'text-status-err font-medium' : 'text-ink'}>
              {toast.message}
            </span>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Dismiss notification"
              className="text-ink-subtle hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<= 56px height) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-hairline bg-surface/95 backdrop-blur-sm pb-safe"
      >
        <div className="grid grid-flow-col auto-cols-fr h-13">
          {primaryMobileItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-ink' : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
