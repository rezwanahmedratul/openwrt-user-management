import React, { useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  ChevronRight,
  FileDiff,
  LayoutGrid,
  MoreHorizontal,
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

export type RoutePath =
  | '/'
  | '/devices'
  | '/preview'
  | '/router'
  | '/logs'
  | '/settings'
  | '/profile';

interface NavItem {
  to: RoutePath;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', shortLabel: 'Home', icon: LayoutGrid },
  { to: '/devices', label: 'Devices', shortLabel: 'Devices', icon: Wifi },
  { to: '/preview', label: 'Config', shortLabel: 'Config', icon: FileDiff },
  { to: '/router', label: 'Router', shortLabel: 'Router', icon: Router, adminOnly: true },
  { to: '/logs', label: 'Audit Log', shortLabel: 'Logs', icon: ScrollText, adminOnly: true },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, adminOnly: true },
  { to: '/profile', label: 'Account', shortLabel: 'Account', icon: User },
];

interface AppShellProps {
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

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'OP'
  );
}

function isRouteActive(pathname: string, to: RoutePath): boolean {
  if (to === '/') return pathname === '/' || pathname === '';
  return pathname === to || pathname.startsWith(`${to}/`);
}

export const AppShell: React.FC<AppShellProps> = ({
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
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const admin = isAdmin(account);
  const publishAllowed = canPublish(account);
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || admin);
  const currentItem =
    visibleItems.find((i) => isRouteActive(pathname, i.to)) ?? visibleItems[0];

  const mobileTabs: Array<
    NavItem | { to: 'more'; shortLabel: string; icon: React.FC<{ className?: string }> }
  > = admin
    ? [
        NAV_ITEMS[0],
        NAV_ITEMS[1],
        NAV_ITEMS[2],
        NAV_ITEMS[3],
        { to: 'more', shortLabel: 'More', icon: MoreHorizontal },
      ]
    : [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[6]];

  const moreRouteActive =
    isRouteActive(pathname, '/settings') ||
    isRouteActive(pathname, '/logs') ||
    isRouteActive(pathname, '/profile');

  const syncUpToDate =
    draftState.routerAppliedVersion !== null &&
    draftState.routerAppliedVersion === draftState.latestPublishedVersion;

  const hasDraftActions =
    draftState.canUndo || draftState.canRedo || draftState.hasUnpublishedChanges;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 border-r border-hairline bg-surface z-30">
        <div className="h-14 px-4 flex items-center justify-between border-b border-hairline">
          <Link
            to="/"
            preload="intent"
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <span className="h-7 w-7 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0">
              <Wifi className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>OpenWrt</span>
          </Link>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                preload="intent"
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-hairline">
          <Link
            to="/profile"
            preload="intent"
            className="w-full text-left flex items-center gap-2.5 p-2 rounded-xl hover:bg-surface-hover transition-colors"
          >
            {account.avatarUrl ? (
              <img
                src={account.avatarUrl}
                alt={account.name}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover shrink-0 border border-hairline"
              />
            ) : (
              <span
                aria-hidden="true"
                className="h-8 w-8 rounded-full bg-surface-2 border border-hairline text-ink text-xs font-semibold inline-flex items-center justify-center shrink-0"
              >
                {getInitials(account.name)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-ink truncate">{account.name}</div>
              <div className="text-[11px] text-ink-subtle truncate">{account.email}</div>
            </div>
          </Link>
        </div>
      </aside>

      {/* Mobile "More" Bottom Sheet */}
      {moreSheetOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex items-end">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMoreSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More options"
            className="relative z-10 w-full rounded-t-3xl bg-surface border-t border-hairline-strong px-4 pt-2 pb-safe-sheet space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-hairline-strong mx-auto" aria-hidden="true" />

            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-3 min-w-0">
                {account.avatarUrl ? (
                  <img
                    src={account.avatarUrl}
                    alt={account.name}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-full object-cover border border-hairline shrink-0"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-10 w-10 rounded-full bg-surface-2 border border-hairline text-ink text-xs font-semibold inline-flex items-center justify-center shrink-0"
                  >
                    {getInitials(account.name)}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{account.name}</div>
                  <div className="text-xs text-ink-subtle truncate">{account.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Close menu"
                className="h-11 w-11 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-2xl border border-hairline bg-canvas overflow-hidden divide-y divide-hairline">
              {admin && (
                <>
                  <Link
                    to="/settings"
                    preload="intent"
                    onClick={() => setMoreSheetOpen(false)}
                    className="w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover"
                  >
                    <span className="flex items-center gap-3">
                      <Settings className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                      <span>Settings</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/logs"
                    preload="intent"
                    onClick={() => setMoreSheetOpen(false)}
                    className="w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover"
                  >
                    <span className="flex items-center gap-3">
                      <ScrollText className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                      <span>Audit Log</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
                  </Link>
                </>
              )}
              <Link
                to="/profile"
                preload="intent"
                onClick={() => setMoreSheetOpen(false)}
                className="w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover"
              >
                <span className="flex items-center gap-3">
                  <User className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                  <span>Account</span>
                </span>
                <ChevronRight className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => onToggleTheme()}
                className="w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover"
              >
                <span className="flex items-center gap-3">
                  {theme === 'dark' ? (
                    <Sun className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                  )}
                  <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                </span>
                <span className="text-xs text-ink-subtle">
                  {theme === 'dark' ? 'Dark' : 'Light'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Top App Bar */}
        <header className="sticky top-0 z-20 h-13 lg:h-14 border-b border-hairline bg-surface/85 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden h-7 w-7 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0">
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="text-base lg:text-sm font-semibold tracking-tight text-ink truncate">
              {currentItem.label}
            </span>

            <span aria-hidden="true" className="hidden sm:inline text-hairline-strong">
              /
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-ink-muted whitespace-nowrap tabular-nums">
              <span>v{draftState.latestPublishedVersion}</span>
              <span aria-hidden="true">·</span>
              <span className={draftState.routerOnline ? 'text-ink-muted' : 'text-ink-subtle'}>
                {draftState.routerOnline
                  ? syncUpToDate
                    ? 'Synced'
                    : `Router v${draftState.routerAppliedVersion ?? 0}`
                  : 'Offline'}
              </span>
            </span>

            {draftState.hasUnpublishedChanges && (
              <span
                data-testid="unpublished-indicator"
                className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-ink whitespace-nowrap"
              >
                <span aria-hidden="true">·</span>
                <span>{draftState.pendingActionCount} unpublished</span>
              </span>
            )}
          </div>

          {/* Desktop Controls */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!draftState.canUndo || busyAction !== null}
              onClick={() => void onUndo()}
              title={draftState.undoSummary ? `Undo: ${draftState.undoSummary}` : 'Undo'}
              aria-label="Undo draft change"
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              disabled={!draftState.canRedo || busyAction !== null}
              onClick={() => void onRedo()}
              title={draftState.redoSummary ? `Redo: ${draftState.redoSummary}` : 'Redo'}
              aria-label="Redo draft change"
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Redo</span>
            </button>

            {publishAllowed && (
              <button
                type="button"
                disabled={!draftState.hasUnpublishedChanges || busyAction !== null}
                onClick={() => void onPublish()}
                className="h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === 'publish' ? 'Publishing…' : 'Publish'}</span>
              </button>
            )}
          </div>

          {/* Mobile/Tablet Top Right Controls */}
          <div className="flex lg:hidden items-center gap-1 shrink-0">
            {!admin && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="h-10 w-10 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <Moon className="h-4.5 w-4.5" aria-hidden="true" />
                )}
              </button>
            )}
            <span className="text-xs font-mono text-ink-subtle tabular-nums px-1.5">
              v{draftState.latestPublishedVersion}
            </span>
          </div>
        </header>

        {/* Allow All Mode Notice */}
        {draftState.allowAllMode && (
          <div className="border-b border-hairline bg-surface-2 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-status-warn font-medium min-w-0">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Allow All Mode is active</span>
            </div>
            {admin && (
              <Link
                to="/settings"
                preload="intent"
                className="text-ink font-medium underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Manage
              </Link>
            )}
          </div>
        )}

        {/* Toast Feedback */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-40 sm:max-w-sm rounded-2xl float-surface px-4 py-3 flex items-center justify-between gap-3 text-xs"
          >
            <span
              className={
                toast.kind === 'error' ? 'text-status-err font-medium' : 'text-ink font-medium'
              }
            >
              {toast.message}
            </span>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Dismiss notification"
              className="h-8 w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-subtle hover:text-ink hover:bg-surface-hover shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main
          className={`flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-8 ${
            hasDraftActions ? 'pb-40 lg:pb-12' : 'pb-24 lg:pb-12'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Ergonomic Thumb-Zone Draft Action Bar */}
      {hasDraftActions && (
        <div className="lg:hidden fixed bottom-[70px] inset-x-3 z-30 pointer-events-none">
          <div className="pointer-events-auto max-w-md mx-auto rounded-2xl float-surface p-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!draftState.canUndo || busyAction !== null}
                onClick={() => void onUndo()}
                aria-label="Undo draft change"
                className="h-11 w-11 inline-flex items-center justify-center rounded-xl bg-surface-2 text-ink disabled:opacity-30 active:scale-95 transition-transform"
              >
                <Undo2 className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!draftState.canRedo || busyAction !== null}
                onClick={() => void onRedo()}
                aria-label="Redo draft change"
                className="h-11 w-11 inline-flex items-center justify-center rounded-xl bg-surface-2 text-ink disabled:opacity-30 active:scale-95 transition-transform"
              >
                <Redo2 className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {draftState.hasUnpublishedChanges && (
              <Link
                to="/preview"
                preload="intent"
                className="flex-1 min-w-0 h-11 px-2 text-left rounded-xl hover:bg-surface-hover transition-colors flex flex-col justify-center"
              >
                <div className="text-xs font-semibold text-ink truncate">
                  {draftState.pendingActionCount} unpublished
                </div>
                <div className="text-[11px] text-ink-subtle truncate">Review diff</div>
              </Link>
            )}

            {publishAllowed && draftState.hasUnpublishedChanges && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void onPublish()}
                className="h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold active:scale-[0.98] disabled:opacity-40 transition-transform whitespace-nowrap shrink-0"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{busyAction === 'publish' ? 'Publishing…' : 'Publish'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-hairline bg-surface/92 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-flow-col auto-cols-fr h-15 max-w-lg mx-auto">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            if (item.to === 'more') {
              const active = moreRouteActive || moreSheetOpen;
              return (
                <button
                  key="more"
                  type="button"
                  onClick={() => setMoreSheetOpen(true)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95 ${
                    active ? 'text-brand' : 'text-ink-subtle hover:text-ink-muted'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="truncate leading-tight">{item.shortLabel}</span>
                </button>
              );
            }
            const active = isRouteActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                preload="intent"
                onClick={() => setMoreSheetOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95 ${
                  active ? 'text-brand' : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate leading-tight">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
