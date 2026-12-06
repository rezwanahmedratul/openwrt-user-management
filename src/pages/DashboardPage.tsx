import React, { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Clock, FileDiff, Wifi } from 'lucide-react';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { api, ApiError, type DashboardResponse } from '../lib/api-client';
import { formatRelativeTime, formatScheduleSummary, formatUptime } from '../lib/format';
import { canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, DraftStateSummary, Group } from '../lib/types';

interface DashboardPageProps {
  account: Account;
  initialData: DashboardResponse;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
  onInvalidate: () => Promise<void>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  account,
  initialData,
  onDraftStateChange,
  onNotify,
  onInvalidate,
}) => {
  const [data, setData] = useState<DashboardResponse>(initialData);
  const pendingOpsRef = useRef(0);
  const groupQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const groupSeqRef = useRef<Map<string, number>>(new Map());

  const admin = isAdmin(account);

  useEffect(() => {
    if (pendingOpsRef.current === 0) {
      setData(initialData);
    }
  }, [initialData]);

  const handleToggleGroup = (group: Group, nextEnabled: boolean) => {
    const delta = nextEnabled ? 1 : -1;
    const nextSeq = (groupSeqRef.current.get(group.id) ?? 0) + 1;
    groupSeqRef.current.set(group.id, nextSeq);
    pendingOpsRef.current += 1;

    // Instant optimistic update: flip switch and active count without locking UI
    setData((curr) => ({
      ...curr,
      groups: curr.groups.map((g) =>
        g.id === group.id ? { ...g, enabled: nextEnabled } : g
      ),
      stats: {
        ...curr.stats,
        activeGroups: Math.max(0, curr.stats.activeGroups + delta),
      },
    }));

    const prevChain = groupQueueRef.current.get(group.id) ?? Promise.resolve();
    const task = prevChain
      .catch(() => {})
      .then(async () => {
        try {
          const res = await api.updateGroup(group.id, { enabled: nextEnabled });
          if (groupSeqRef.current.get(group.id) === nextSeq) {
            onDraftStateChange(res.draftState);
            setData((curr) => ({
              ...curr,
              draftState: res.draftState,
              groups: curr.groups.map((g) =>
                g.id === group.id && res.group ? res.group : g
              ),
            }));
            onNotify(`${group.name} ${nextEnabled ? 'enabled' : 'paused'}`);
          }
        } catch (err) {
          if (groupSeqRef.current.get(group.id) === nextSeq) {
            setData((curr) => ({
              ...curr,
              groups: curr.groups.map((g) =>
                g.id === group.id ? { ...g, enabled: !nextEnabled } : g
              ),
              stats: {
                ...curr.stats,
                activeGroups: Math.max(0, curr.stats.activeGroups - delta),
              },
            }));
            onNotify(
              err instanceof ApiError ? err.message : 'Unable to update group',
              'error'
            );
          }
        } finally {
          pendingOpsRef.current = Math.max(0, pendingOpsRef.current - 1);
          if (pendingOpsRef.current === 0) {
            void onInvalidate();
          }
        }
      });

    groupQueueRef.current.set(group.id, task);
  };

  const { stats, groups, heartbeat, recentActivity, draftState } = data;
  const syncMatched =
    heartbeat && heartbeat.configVersion === draftState.latestPublishedVersion;

  return (
    <div className="space-y-6 lg:space-y-7">
      {/* Desktop Header Row */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Overview</h1>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/devices"
            preload="intent"
            className="h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap inline-flex items-center"
          >
            Devices
          </Link>
          <Link
            to="/preview"
            preload="intent"
            className="h-9 px-3.5 rounded-xl bg-accent text-on-accent text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Review Diff</span>
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <section aria-label="Network metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Link
          to="/devices"
          preload="intent"
          className="text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block"
        >
          <div className="text-xs font-medium text-ink-muted">Allowed</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {stats.allowedDevices}
            <span className="text-sm font-normal text-ink-subtle"> / {stats.totalDevices}</span>
          </div>
          <div className="text-xs text-ink-subtle tabular-nums truncate">
            {stats.blockedDevices} blocked
          </div>
        </Link>

        <Link
          to="/devices"
          preload="intent"
          className="text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block"
        >
          <div className="text-xs font-medium text-ink-muted">Groups</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {stats.activeGroups}
            <span className="text-sm font-normal text-ink-subtle"> / {stats.totalGroups}</span>
          </div>
          <div className="text-xs text-ink-subtle tabular-nums truncate">
            {groups.filter((g) => formatScheduleSummary(g)).length} scheduled
          </div>
        </Link>

        <Link
          to="/preview"
          preload="intent"
          className="text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block"
        >
          <div className="text-xs font-medium text-ink-muted">Config</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            v{draftState.latestPublishedVersion}
          </div>
          <div className="text-xs tabular-nums truncate">
            {draftState.hasUnpublishedChanges ? (
              <span className="text-ink font-medium">
                {draftState.pendingActionCount} unpublished
              </span>
            ) : (
              <span className="text-ink-subtle">Up to date</span>
            )}
          </div>
        </Link>

        {admin ? (
          <Link
            to="/router"
            preload="intent"
            className="text-left p-4 lg:p-5 rounded-2xl card-surface hover:border-hairline-strong active:scale-[0.99] transition-all space-y-1.5 block"
          >
            <div className="text-xs font-medium text-ink-muted">Router</div>
            <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
              {heartbeat ? (heartbeat.wanStatus === 'online' ? 'Online' : 'Offline') : '—'}
            </div>
            <div className="text-xs text-ink-subtle tabular-nums truncate">
              {heartbeat
                ? syncMatched
                  ? `${formatUptime(heartbeat.uptime)} · v${heartbeat.configVersion}`
                  : `On v${heartbeat.configVersion}`
                : 'No signal'}
            </div>
          </Link>
        ) : (
          <div className="text-left p-4 lg:p-5 rounded-2xl card-surface space-y-1.5">
            <div className="text-xs font-medium text-ink-muted">Router</div>
            <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
              {heartbeat ? (heartbeat.wanStatus === 'online' ? 'Online' : 'Offline') : '—'}
            </div>
            <div className="text-xs text-ink-subtle tabular-nums truncate">
              {heartbeat
                ? syncMatched
                  ? `${formatUptime(heartbeat.uptime)} · v${heartbeat.configVersion}`
                  : `On v${heartbeat.configVersion}`
                : 'No signal'}
            </div>
          </div>
        )}
      </section>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Groups */}
        <section className="lg:col-span-7 rounded-2xl card-surface overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Groups</h2>
            <Link
              to="/devices"
              preload="intent"
              className="h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap"
            >
              <span>All devices</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {groups.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-ink-muted">No groups yet.</p>
              {admin && (
                <Link
                  to="/devices"
                  preload="intent"
                  className="inline-flex items-center justify-center h-11 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold"
                >
                  Create Group
                </Link>
              )}
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {groups.map((group) => {
                const manageable = canManageGroup(account, group.id);
                const schedule = formatScheduleSummary(group);
                return (
                  <div
                    key={group.id}
                    className="px-4 sm:px-5 py-3.5 min-h-[64px] flex items-center justify-between gap-4 hover:bg-surface-2/60 transition-colors"
                  >
                    <Link
                      to="/devices"
                      search={{ groupId: group.id }}
                      preload="intent"
                      className="min-w-0 text-left flex-1 space-y-1"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink truncate">
                          {group.name}
                        </span>
                        <span className="text-xs text-ink-subtle tabular-nums shrink-0">
                          {group.allowedCount ?? 0}/{group.deviceCount ?? 0}
                        </span>
                      </div>
                      {(schedule || group.description) && (
                        <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {schedule && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{schedule}</span>
                            </span>
                          )}
                          {!schedule && group.description && (
                            <span className="truncate">{group.description}</span>
                          )}
                        </div>
                      )}
                    </Link>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="hidden sm:inline text-xs text-ink-subtle w-12 text-right">
                        {group.enabled ? 'On' : 'Paused'}
                      </span>
                      <ToggleSwitch
                        checked={group.enabled}
                        disabled={!manageable}
                        onChange={(next) => handleToggleGroup(group, next)}
                        label={`Toggle group ${group.name}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Router + Activity */}
        <div className="lg:col-span-5 space-y-5 lg:space-y-6">
          <section className="rounded-2xl card-surface overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink">Router</h2>
              {admin && (
                <Link
                  to="/router"
                  preload="intent"
                  className="h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap"
                >
                  <span>Details</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            {heartbeat ? (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <div className="text-[11px] text-ink-subtle">CPU</div>
                    <div className="text-sm font-mono font-semibold text-ink tabular-nums mt-0.5">
                      {heartbeat.cpuUsage.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-subtle">Memory</div>
                    <div className="text-sm font-mono font-semibold text-ink tabular-nums mt-0.5">
                      {heartbeat.memoryUsage.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-subtle">Clients</div>
                    <div className="text-sm font-mono font-semibold text-ink tabular-nums mt-0.5">
                      {heartbeat.clientCount}
                    </div>
                  </div>
                </div>
                <div className="pt-3 border-t border-hairline flex items-center justify-between gap-2 text-xs text-ink-subtle">
                  <span className="font-mono truncate">{heartbeat.openwrtVersion}</span>
                  <span className="tabular-nums shrink-0">
                    {formatRelativeTime(heartbeat.createdAt)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-5 flex items-center gap-3 text-xs text-ink-muted">
                <Wifi className="h-4 w-4 text-ink-subtle shrink-0" aria-hidden="true" />
                <span>No heartbeat received yet.</span>
              </div>
            )}
          </section>

          <section className="rounded-2xl card-surface overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink">Activity</h2>
              {admin && (
                <Link
                  to="/logs"
                  preload="intent"
                  className="h-8 px-2 -mr-2 text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-0.5 whitespace-nowrap"
                >
                  <span>All logs</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            {recentActivity.length === 0 ? (
              <div className="p-5 text-xs text-ink-muted">No recent activity.</div>
            ) : (
              <div className="divide-y divide-hairline">
                {recentActivity.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-medium text-ink truncate">
                        {entry.action}
                      </div>
                      <div className="text-[11px] text-ink-subtle truncate">
                        {entry.actorName ?? entry.actorLabel ?? 'Deleted account'}
                      </div>
                    </div>
                    <span className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums shrink-0">
                      {formatRelativeTime(entry.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
