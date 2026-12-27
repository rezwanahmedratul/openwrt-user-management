import React, { useCallback, useRef, useState } from 'react';
import { Link, useRouter, useRouterState } from '@tanstack/react-router';
import {
  ChevronRight,
  Download,
  FileDiff,
  History,
  LayoutGrid,
  MoreHorizontal,
  Moon,
  Redo2,
  RotateCcw,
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
import { formatDateTime12h, formatRelativeTime } from '../lib/format';
import { prefetchMoreRoutes } from '../lib/prefetch';
import {
  APP_ROUTES,
  type AppRoutePath,
  canAccessSettings,
  canPublish,
  isAdmin,
  isRouteAllowed,
} from '../lib/rbac';
import { useDialogA11y } from '../lib/ui-hooks';
import type { Account, DraftActionListItem, DraftStateSummary } from '../lib/types';

export type RoutePath = AppRoutePath;

interface NavItem {
  to: RoutePath;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}

const ROUTE_ICONS: Record<RoutePath, React.FC<{ className?: string }>> = {
  '/': LayoutGrid,
  '/devices': Wifi,
  '/preview': FileDiff,
  '/router': Router,
  '/logs': ScrollText,
  '/settings': Settings,
  '/profile': User,
};

const NAV_ITEMS: NavItem[] = APP_ROUTES.map((entry) => ({
  to: entry.to,
  label: entry.label,
  shortLabel: entry.shortLabel,
  icon: ROUTE_ICONS[entry.to],
}));

interface AppShellProps {
  account: Account;
  draftState: DraftStateSummary;
  draftActions: DraftActionListItem[];
  hasAnyLocalEdits: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onDiscardDraft: () => void;
  onPublish: () => Promise<void>;
  busyAction: 'undo' | 'redo' | 'publish' | 'apply' | null;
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
  draftActions,
  hasAnyLocalEdits,
  theme,
  onToggleTheme,
  onUndo,
  onRedo,
  onDiscardDraft,
  onPublish,
  busyAction,
  toast,
  onDismissToast,
  children,
}) => {
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [draftDrawerOpen, setDraftDrawerOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const moreSheetRef = useRef<HTMLDivElement>(null);
  const draftDrawerRef = useRef<HTMLDivElement>(null);
  const closeMoreSheet = useCallback(() => setMoreSheetOpen(false), []);
  const closeDraftDrawer = useCallback(() => {
    setDraftDrawerOpen(false);
    setConfirmDiscard(false);
  }, []);
  useDialogA11y(moreSheetOpen, closeMoreSheet, moreSheetRef);
  useDialogA11y(draftDrawerOpen, closeDraftDrawer, draftDrawerRef);
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const openDraftDrawer = () => {
    setConfirmDiscard(false);
    setDraftDrawerOpen(true);
  };

  const handleDrawerUndo = async () => {
    await onUndo();
  };

  const handleDrawerRedo = async () => {
    await onRedo();
  };

  const admin = isAdmin(account);
  const publishAllowed = canPublish(account);
  const settingsAllowed = canAccessSettings(account);
  const visibleItems = NAV_ITEMS.filter((item) => isRouteAllowed(account, item.to));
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
    : settingsAllowed
      ? [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[5], NAV_ITEMS[6]]
      : [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[6]];

  const moreRouteActive =
    isRouteActive(pathname, '/settings') ||
    isRouteActive(pathname, '/logs') ||
    isRouteActive(pathname, '/profile');

  const syncUpToDate =
    draftState.routerAppliedVersion !== null &&
    draftState.routerAppliedVersion === draftState.latestPublishedVersion;

  const hasDraftActions =
    draftState.canUndo ||
    draftState.canRedo ||
    draftState.pendingActionCount > 0 ||
    draftState.hasUnpublishedChanges ||
    hasAnyLocalEdits;

  const undoTitle = draftState.undoBlockedReason
    ? draftState.undoBlockedReason
    : draftState.undoSummary
      ? `Undo: ${draftState.undoSummary} (Ctrl/Cmd+Z)`
      : 'Nothing to undo';

  const redoTitle = draftState.redoBlockedReason
    ? draftState.redoBlockedReason
    : draftState.redoSummary
      ? `Redo: ${draftState.redoSummary} (Ctrl/Cmd+Shift+Z)`
      : 'Nothing to redo';

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col md:flex-row">
      {/* Desktop & Tablet Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-20 lg:w-60 md:shrink-0 md:fixed md:inset-y-0 md:left-0 border-r border-hairline bg-surface z-30">
        <div className="h-14 px-2 lg:px-4 flex items-center justify-center lg:justify-between border-b border-hairline shrink-0">
          <Link
            to="/"
            preload="intent"
            title="OpenWrt Access Manager"
            className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <span className="h-8 w-8 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0">
              <Wifi className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="hidden lg:inline">OpenWrt</span>
          </Link>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-2 lg:px-3 py-3 space-y-1 lg:space-y-0.5 overflow-y-auto">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                preload="intent"
                aria-current={active ? 'page' : undefined}
                title={item.label}
                className={`w-full flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-3 py-2.5 px-1 lg:px-3 lg:py-2.5 rounded-xl font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-4.5 w-4.5 lg:h-4 lg:w-4 shrink-0" aria-hidden="true" />
                <span className="text-[10px] lg:text-sm font-medium tracking-tight truncate leading-tight text-center lg:text-left">
                  <span className="lg:hidden">{item.shortLabel}</span>
                  <span className="hidden lg:inline">{item.label}</span>
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="p-2 lg:p-3 border-t border-hairline space-y-1 shrink-0">
          <a
            href="/api/android/latest"
            title="Download latest Android app"
            aria-label="Download latest Android app"
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 h-9 lg:px-2.5 rounded-xl text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline truncate">Android App</span>
          </a>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            className="w-full flex lg:hidden items-center justify-center h-9 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Moon className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </button>
          <Link
            to="/profile"
            preload="intent"
            title={`${account.name} (${account.email})`}
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 p-1.5 lg:p-2 rounded-xl hover:bg-surface-hover transition-colors"
          >
            {account.avatarUrl && !avatarFailed ? (
              <img
                src={account.avatarUrl}
                alt={account.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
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
            <div className="hidden lg:block min-w-0 flex-1 text-left">
              <div className="text-xs font-semibold text-ink truncate">{account.name}</div>
              <div className="text-[11px] text-ink-subtle truncate">{account.email}</div>
            </div>
          </Link>
        </div>
      </aside>

      {/* Mobile "More" Bottom Sheet */}
      {moreSheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex items-end">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMoreSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={moreSheetRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="More options"
            className="relative z-10 w-full rounded-t-3xl bg-surface border-t border-hairline-strong px-4 pt-2 pb-safe-sheet space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-hairline-strong mx-auto" aria-hidden="true" />

            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-3 min-w-0">
                {account.avatarUrl && !avatarFailed ? (
                  <img
                    src={account.avatarUrl}
                    alt={account.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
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
              <a
                href="/api/android/latest"
                onClick={() => setMoreSheetOpen(false)}
                className="w-full min-h-[52px] px-4 flex items-center justify-between text-sm font-medium text-ink active:bg-surface-hover"
              >
                <span className="flex items-center gap-3">
                  <Download className="h-4.5 w-4.5 text-ink-muted" aria-hidden="true" />
                  <span>Android App</span>
                </span>
                <span className="text-xs text-ink-subtle">APK</span>
              </a>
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
      <div className="flex-1 flex flex-col min-w-0 md:pl-20 lg:pl-60">
        {/* Top App Bar */}
        <header className="sticky top-0 z-20 h-13 md:h-14 border-b border-hairline bg-surface/85 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden h-7 w-7 rounded-lg bg-brand text-on-brand inline-flex items-center justify-center shrink-0">
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="text-base md:text-sm font-semibold tracking-tight text-ink truncate">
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

            {(draftState.hasUnpublishedChanges || draftState.pendingActionCount > 0) && (
              <span
                data-testid="unpublished-indicator"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-ink whitespace-nowrap"
              >
                <span aria-hidden="true">·</span>
                <span>
                  {draftState.hasUnpublishedChanges
                    ? `${draftState.pendingActionCount} unpublished`
                    : `${draftState.pendingActionCount} draft`}
                </span>
              </span>
            )}
          </div>

          {/* Desktop & Tablet Controls */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {hasDraftActions && (
              <>
                <button
                  type="button"
                  onClick={openDraftDrawer}
                  title="View local changes"
                  aria-label="View draft action history"
                  className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0 tabular-nums"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Draft ({draftState.pendingActionCount})</span>
                </button>

                <button
                  type="button"
                  disabled={!draftState.canUndo || busyAction !== null}
                  onClick={() => void onUndo()}
                  title={undoTitle}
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
                  title={redoTitle}
                  aria-label="Redo draft change"
                  className="h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Redo</span>
                </button>
              </>
            )}

            {publishAllowed && draftState.hasUnpublishedChanges && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void onPublish()}
                className="h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === 'publish' ? 'Publishing…' : 'Publish'}</span>
              </button>
            )}
          </div>

          {/* Mobile Top Right Controls */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            {hasDraftActions && (
              <>
                <button
                  type="button"
                  onClick={openDraftDrawer}
                  title="View local changes"
                  aria-label="View draft action history"
                  className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-surface-hover active:scale-95 transition-all shrink-0"
                >
                  <History className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={!draftState.canUndo || busyAction !== null}
                  onClick={() => void onUndo()}
                  title={undoTitle}
                  aria-label="Undo draft change"
                  className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas text-ink hover:bg-surface-hover active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all shrink-0"
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={!draftState.canRedo || busyAction !== null}
                  onClick={() => void onRedo()}
                  title={redoTitle}
                  aria-label="Redo draft change"
                  className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-hairline bg-canvas text-ink hover:bg-surface-hover active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all shrink-0"
                >
                  <Redo2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}

            {publishAllowed && draftState.hasUnpublishedChanges && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void onPublish()}
                aria-label="Publish draft changes"
                className="h-10 px-2.5 inline-flex items-center gap-1 rounded-lg bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover active:scale-95 disabled:opacity-40 transition-all whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === 'publish' ? '…' : 'Publish'}</span>
              </button>
            )}

            {!admin && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </header>

        {/* Draft Actions Drawer / Modal */}
        {draftDrawerOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setDraftDrawerOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={draftDrawerRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label="Draft action history"
              className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-surface border border-hairline-strong shadow-xl overflow-hidden flex flex-col max-h-[82vh]"
            >
              <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-ink">Local Changes</h2>
                  <p className="text-xs text-ink-subtle tabular-nums mt-0.5">
                    {draftState.pendingActionCount} pending · Kept in memory until Publish
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeDraftDrawer}
                  aria-label="Close draft history"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-hairline">
                {draftActions.length === 0 ? (
                  <div className="p-6 text-xs text-ink-muted">
                    No unpublished local changes.
                  </div>
                ) : (
                  draftActions.map((item) => (
                    <div
                      key={item.id}
                      className={`px-5 py-3.5 space-y-1 ${
                        item.undone ? 'opacity-60 bg-surface-2/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`text-xs font-medium text-ink truncate ${
                            item.undone ? 'line-through' : ''
                          }`}
                        >
                          {item.summary}
                        </span>
                        <span className="text-[11px] font-medium text-ink-subtle shrink-0">
                          {item.undone ? 'Undone' : 'Staged locally'}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-subtle flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                        <span>{item.actorName ?? item.actorLabel ?? 'Operator'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(item.createdAt)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {confirmDiscard ? (
                <div className="px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex flex-wrap items-center justify-between gap-2 pb-safe-sheet sm:pb-3.5">
                  <span className="text-xs font-medium text-ink">
                    Discard all {draftActions.length} local{' '}
                    {draftActions.length === 1 ? 'change' : 'changes'}?
                  </span>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(false)}
                      className="h-9 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDiscard(false);
                        setDraftDrawerOpen(false);
                        onDiscardDraft();
                      }}
                      className="h-9 px-3.5 rounded-xl bg-status-err text-white text-xs font-semibold hover:opacity-90"
                    >
                      Confirm Discard
                    </button>
                  </div>
                </div>
              ) : (
                <div className="px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex flex-wrap items-center justify-between gap-2 pb-safe-sheet sm:pb-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!draftState.canUndo || busyAction !== null}
                      onClick={() => void handleDrawerUndo()}
                      className="h-10 sm:h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={!draftState.canRedo || busyAction !== null}
                      onClick={() => void handleDrawerRedo()}
                      className="h-10 sm:h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Redo</span>
                    </button>
                    {hasAnyLocalEdits && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setConfirmDiscard(true)}
                        className="h-10 sm:h-9 px-3 inline-flex items-center gap-1.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-status-err hover:bg-surface-hover disabled:opacity-35 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Discard</span>
                      </button>
                    )}
                  </div>

                  {publishAllowed && draftState.hasUnpublishedChanges && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => {
                        setDraftDrawerOpen(false);
                        void onPublish();
                      }}
                      className="h-10 sm:h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:bg-surface-2 disabled:text-ink-subtle disabled:border disabled:border-hairline disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Publish</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Allow All Mode Notice */}
        {draftState.allowAllMode && (
          <div className="border-b border-hairline bg-surface-2 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-ink font-medium min-w-0">
              <ShieldAlert className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="truncate">
                {draftState.allowAllUntil
                  ? `Allow All Mode is active until ${formatDateTime12h(draftState.allowAllUntil)}`
                  : 'Allow All Mode is active'}
              </span>
            </div>
            {settingsAllowed && (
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
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-40 sm:max-w-sm rounded-2xl float-surface px-4 py-3 flex items-center justify-between gap-3 text-xs"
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
        <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-5 md:py-6 lg:py-8 pb-24 md:pb-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-hairline bg-surface/92 backdrop-blur-md pb-safe"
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
                  onMouseEnter={() => prefetchMoreRoutes(router, account)}
                  onFocus={() => prefetchMoreRoutes(router, account)}
                  onTouchStart={() => prefetchMoreRoutes(router, account)}
                  onClick={() => {
                    prefetchMoreRoutes(router, account);
                    setMoreSheetOpen(true);
                  }}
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
