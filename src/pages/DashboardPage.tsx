import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, FileDiff, Router } from 'lucide-react';
import type { RouteKey } from '../components/AppShell';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { api, ApiError, type DashboardResponse } from '../lib/api-client';
import { formatRelativeTime, formatScheduleSummary, formatUptime } from '../lib/format';
import { canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, DraftStateSummary, Group } from '../lib/types';

interface DashboardPageProps {
  account: Account;
  refreshNonce: number;
  onNavigate: (route: RouteKey, opts?: { groupId?: string }) => void;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  account,
  refreshNonce,
  onNavigate,
  onDraftStateChange,
  onNotify,
}) => {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const admin = isAdmin(account);

  const load = async () => {
    try {
      const res = await api.getDashboard();
      setData(res);
      onDraftStateChange(res.draftState);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshNonce]);

  const handleToggleGroup = async (group: Group, nextEnabled: boolean) => {
    setTogglingId(group.id);
    try {
      const res = await api.updateGroup(group.id, { enabled: nextEnabled });
      onDraftStateChange(res.draftState);
      onNotify(`${nextEnabled ? 'Enabled' : 'Disabled'} ${group.name} in draft`);
      await load();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Unable to update group', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-hairline rounded-lg overflow-hidden bg-surface">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 h-24 border-r border-b lg:border-b-0 border-hairline animate-pulse bg-surface-2/40" />
          ))}
        </div>
        <div className="h-72 rounded-lg border border-hairline bg-surface animate-pulse" />
      </div>
    );
  }

  if (!data) return null;

  const { stats, groups, heartbeat, recentActivity, draftState } = data;
  const syncMatched =
    heartbeat && heartbeat.configVersion === draftState.latestPublishedVersion;

  return (
    <div className="space-y-8">
      {/* Page Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Network Overview
          </h1>
          <p className="text-sm text-ink-muted">
            {admin
              ? 'Manage per-device allowlists, group schedules, and versioned OpenWrt firewall configs.'
              : `Scoped workspace for ${account.groupPermissions.length} assigned group${account.groupPermissions.length === 1 ? '' : 's'}.`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="h-9 px-3.5 rounded-md border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            Manage Devices
          </button>
          <button
            type="button"
            onClick={() => onNavigate('preview')}
            className="h-9 px-3.5 rounded-md bg-accent text-on-accent text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Inspect Diff</span>
          </button>
        </div>
      </div>

      {/* 4-Column Flat Monochrome Metric Strip */}
      <section aria-label="Network metrics" className="grid grid-cols-2 lg:grid-cols-4 border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="p-5 border-b lg:border-b-0 border-r border-hairline space-y-1.5">
          <div className="text-xs text-ink-muted">Allowed Devices</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {stats.allowedDevices}
            <span className="text-sm font-normal text-ink-subtle"> / {stats.totalDevices}</span>
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {stats.blockedDevices} blocked{admin && stats.ungroupedCount > 0 ? ` · ${stats.ungroupedCount} ungrouped` : ''}
          </div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-hairline space-y-1.5">
          <div className="text-xs text-ink-muted">Active Groups</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {stats.activeGroups}
            <span className="text-sm font-normal text-ink-subtle"> / {stats.totalGroups}</span>
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {groups.filter((g) => formatScheduleSummary(g)).length} with time schedules
          </div>
        </div>

        <div className="p-5 border-r border-hairline space-y-1.5">
          <div className="text-xs text-ink-muted">Published Config</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            v{draftState.latestPublishedVersion}
          </div>
          <div className="text-xs tabular-nums">
            {draftState.hasUnpublishedChanges ? (
              <span className="text-status-warn font-medium">
                {draftState.pendingActionCount} pending draft edit{draftState.pendingActionCount === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="text-ink-subtle">Draft matches published</span>
            )}
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="text-xs text-ink-muted">Router Status</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {heartbeat ? (heartbeat.wanStatus === 'online' ? 'Online' : 'Offline') : 'No Data'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {heartbeat
              ? `Uptime ${formatUptime(heartbeat.uptime)} · ${syncMatched ? `v${heartbeat.configVersion} applied` : `on v${heartbeat.configVersion}`}`
              : 'Waiting for first heartbeat'}
          </div>
        </div>
      </section>

      {/* Main 2-Column Balanced Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Quick Group Controls */}
        <section className="lg:col-span-7 border border-hairline rounded-lg bg-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">Quick Group Controls</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Toggle internet access for entire groups. Changes enter draft state until published.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('devices')}
              className="text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>All devices</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {groups.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm text-ink-muted">No groups available for your account.</p>
              {admin && (
                <button
                  type="button"
                  onClick={() => onNavigate('devices')}
                  className="h-9 px-4 rounded-md bg-accent text-on-accent text-xs font-semibold"
                >
                  Create First Group
                </button>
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
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-2/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('devices', { groupId: group.id })}
                      className="min-w-0 text-left flex-1 space-y-0.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-ink truncate">{group.name}</span>
                        <span className="text-xs text-ink-subtle tabular-nums shrink-0">
                          {group.allowedCount ?? 0}/{group.deviceCount ?? 0} allowed
                        </span>
                      </div>
                      <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {group.description && <span className="truncate">{group.description}</span>}
                        {schedule && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{schedule}</span>
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="hidden sm:inline text-xs text-ink-subtle w-14 text-right">
                        {group.enabled ? 'Active' : 'Paused'}
                      </span>
                      <ToggleSwitch
                        checked={group.enabled}
                        disabled={!manageable || togglingId === group.id}
                        onChange={(next) => void handleToggleGroup(group, next)}
                        label={`Toggle group ${group.name}`}
                        size="sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Router Snapshot + Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Router className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink">Router Telemetry</h2>
              </div>
              {admin && (
                <button
                  type="button"
                  onClick={() => onNavigate('router')}
                  className="text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap"
                >
                  Details
                </button>
              )}
            </div>

            {heartbeat ? (
              <div className="p-5 space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-ink-muted">Firmware</span>
                  <span className="text-xs font-mono text-ink text-right truncate">
                    {heartbeat.openwrtVersion}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-hairline">
                  <div>
                    <div className="text-[11px] text-ink-subtle">CPU Load</div>
                    <div className="text-sm font-mono font-medium text-ink tabular-nums mt-0.5">
                      {heartbeat.cpuUsage.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-subtle">Memory</div>
                    <div className="text-sm font-mono font-medium text-ink tabular-nums mt-0.5">
                      {heartbeat.memoryUsage.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-subtle">Clients</div>
                    <div className="text-sm font-mono font-medium text-ink tabular-nums mt-0.5">
                      {heartbeat.clientCount}
                    </div>
                  </div>
                </div>
                <div className="pt-3 border-t border-hairline flex items-center justify-between text-xs text-ink-subtle">
                  <span>Last heartbeat</span>
                  <span className="tabular-nums">{formatRelativeTime(heartbeat.createdAt)}</span>
                </div>
              </div>
            ) : (
              <div className="p-5 text-xs text-ink-muted">
                No router heartbeats received yet. Configure <code className="font-mono">sync-config.sh</code> on your OpenWrt router.
              </div>
            )}
          </section>

          <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink">Recent Activity</h2>
              {admin && (
                <button
                  type="button"
                  onClick={() => onNavigate('logs')}
                  className="text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap"
                >
                  Full log
                </button>
              )}
            </div>

            {recentActivity.length === 0 ? (
              <div className="p-5 text-xs text-ink-muted">No recorded actions yet.</div>
            ) : (
              <div className="divide-y divide-hairline">
                {recentActivity.slice(0, 5).map((entry) => (
                  <div key={entry.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-medium text-ink truncate">
                        {entry.action}
                      </div>
                      <div className="text-xs text-ink-subtle truncate">
                        {entry.actorName ?? 'Operator'} · {entry.targetType}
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
