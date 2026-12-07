import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, RefreshCw } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import {
  formatDiskFreeKB,
  formatRelativeTime,
  formatTimestamp,
  formatUptime,
} from '../lib/format';
import { prefetchRouterQuery, scheduleIdle } from '../lib/prefetch';
import type {
  DraftStateSummary,
  PublishedConfigMeta,
  RouterHeartbeat,
  RouterSyncLog,
} from '../lib/types';

interface RouterPageProps {
  initialData: {
    heartbeat: RouterHeartbeat | null;
    syncLogs: RouterSyncLog[];
    syncTotal: number;
    latestPublished: PublishedConfigMeta | null;
  };
  limit: number;
  page: number;
  onPaginationChange: (next: { limit?: number; page?: number }) => void;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

const SYNC_LIMIT_OPTIONS = [5, 10, 25, 50] as const;

export const RouterPage: React.FC<RouterPageProps> = ({
  initialData,
  limit,
  page,
  onPaginationChange,
  onDraftStateChange,
  onNotify,
}) => {
  const [heartbeat, setHeartbeat] = useState<RouterHeartbeat | null>(initialData.heartbeat);
  const [syncLogs, setSyncLogs] = useState<RouterSyncLog[]>(initialData.syncLogs);
  const [syncTotal, setSyncTotal] = useState<number>(initialData.syncTotal);
  const [latestPublished, setLatestPublished] = useState<PublishedConfigMeta | null>(
    initialData.latestPublished
  );
  const [simulating, setSimulating] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  useEffect(() => {
    setHeartbeat(initialData.heartbeat);
    setSyncLogs(initialData.syncLogs);
    setSyncTotal(initialData.syncTotal);
    setLatestPublished(initialData.latestPublished);
  }, [initialData]);

  const handleSimulateSync = async () => {
    setSimulating(true);
    try {
      const res = await api.simulateRouterSync(limit);
      setHeartbeat(res.heartbeat);
      setSyncLogs(res.syncLogs);
      setSyncTotal(res.syncTotal);
      setLatestPublished(res.latestPublished);
      if (page !== 1) {
        onPaginationChange({ limit, page: 1 });
      }
      onDraftStateChange(res.draftState);
      onNotify(`Synced v${res.latestPublished?.version ?? 0}`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Sync failed', 'error');
    } finally {
      setSimulating(false);
    }
  };

  const setupSnippet = `chmod +x /root/sync-config.sh
chmod 600 /root/openwrt-sync-env.sh

# /etc/crontabs/root
*/5 * * * * . /root/openwrt-sync-env.sh && /root/sync-config.sh >> /tmp/sync-config.log 2>&1

# Test heartbeat
. /root/openwrt-sync-env.sh && /root/sync-config.sh heartbeat`;

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(setupSnippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'error');
    }
  };

  const isSynced =
    heartbeat !== null &&
    latestPublished !== null &&
    heartbeat.configVersion === latestPublished.version;

  const totalPages = Math.max(1, Math.ceil(syncTotal / limit));
  const startIndex = syncTotal === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min((page - 1) * limit + syncLogs.length, syncTotal);

  useEffect(() => {
    if (page >= totalPages) return;
    return scheduleIdle(() => {
      prefetchRouterQuery({ limit, offset: page * limit });
    }, 1000);
  }, [page, totalPages, limit]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="hidden md:block text-2xl font-semibold tracking-tight text-ink">
          Router
        </h1>

        <button
          type="button"
          disabled={simulating || !latestPublished}
          onClick={() => void handleSimulateSync()}
          className="w-full sm:w-auto h-12 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-sm sm:text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${simulating ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{simulating ? 'Syncing…' : 'Test Sync'}</span>
        </button>
      </div>

      {/* Telemetry Grid */}
      <section aria-label="Router metrics" className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-4 lg:p-5 rounded-2xl card-surface space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">Status</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {heartbeat ? (heartbeat.wanStatus === 'online' ? 'Online' : 'Offline') : '—'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums truncate">
            {heartbeat
              ? isSynced
                ? `v${heartbeat.configVersion} synced`
                : `v${heartbeat.configVersion} of v${latestPublished?.version ?? 0}`
              : 'No signal'}
          </div>
        </div>

        <div className="p-4 lg:p-5 rounded-2xl card-surface space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">Uptime</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {heartbeat ? formatUptime(heartbeat.uptime) : '—'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums truncate">
            {heartbeat ? formatRelativeTime(heartbeat.createdAt) : '—'}
          </div>
        </div>

        <div className="p-4 lg:p-5 rounded-2xl card-surface space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">Load / RAM</div>
          <div className="text-xl lg:text-2xl font-semibold font-mono tracking-tight text-ink tabular-nums">
            {heartbeat
              ? `${heartbeat.cpuUsage.toFixed(2)} · ${heartbeat.memoryUsage.toFixed(0)}%`
              : '—'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums truncate">
            {heartbeat ? `${formatDiskFreeKB(heartbeat.diskFree)} free` : '—'}
          </div>
        </div>

        <div className="p-4 lg:p-5 rounded-2xl card-surface space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">Active Leases</div>
          <div className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
            {heartbeat ? heartbeat.clientCount : '—'}
          </div>
          <div className="text-xs text-ink-subtle font-mono truncate">
            {heartbeat ? heartbeat.openwrtVersion : '—'}
          </div>
        </div>
      </section>

      {heartbeat?.lastError && (
        <div
          role="alert"
          className="rounded-2xl border border-status-err/30 bg-surface px-4 py-3 text-xs text-status-err"
        >
          {heartbeat.lastError}
        </div>
      )}

      {/* Sync History */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Sync History</h2>
          <span className="text-xs text-ink-subtle tabular-nums">{syncTotal}</span>
        </div>

        {syncLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">No sync events yet.</div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-surface-2/60 text-ink-muted">
                    <th className="py-2.5 px-4 font-medium">Version</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Note</th>
                    <th className="py-2.5 px-4 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {syncLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-surface-2/40">
                      <td className="py-3 px-4 font-mono font-medium text-ink tabular-nums whitespace-nowrap">
                        v{log.version}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium capitalize ${
                            log.status === 'applied'
                              ? 'text-status-ok'
                              : log.status === 'rolled_back'
                                ? 'text-status-warn'
                                : 'text-status-err'
                          }`}
                        >
                          {log.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-ink-muted">{log.error ?? '—'}</td>
                      <td className="py-3 px-4 text-right font-mono text-ink-subtle tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-hairline">
              {syncLogs.map((log) => (
                <div key={log.id} className="px-4 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                        v{log.version}
                      </span>
                      <span
                        className={`text-xs font-medium capitalize ${
                          log.status === 'applied'
                            ? 'text-status-ok'
                            : log.status === 'rolled_back'
                              ? 'text-status-warn'
                              : 'text-status-err'
                        }`}
                      >
                        {log.status.replace('_', ' ')}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-ink-subtle tabular-nums">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  {log.error && <div className="text-xs text-status-err">{log.error}</div>}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Pagination Footer */}
        {(syncTotal > 0 || page > 1) && (
          <div className="px-4 sm:px-5 py-3 border-t border-hairline bg-surface-2/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
              <span className="text-ink-subtle tabular-nums">
                {syncTotal === 0
                  ? '0 sync events'
                  : `Showing ${startIndex}–${endIndex} of ${syncTotal}`}
              </span>
              <label className="inline-flex items-center gap-2 text-ink-muted">
                <span>Show</span>
                <select
                  aria-label="Sync history rows per page"
                  value={limit}
                  onChange={(e) =>
                    onPaginationChange({ limit: Number(e.target.value), page: 1 })
                  }
                  className="h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink tabular-nums"
                >
                  {SYNC_LIMIT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onMouseEnter={() =>
                  page > 1 &&
                  prefetchRouterQuery({ limit, offset: Math.max(0, (page - 2) * limit) })
                }
                onFocus={() =>
                  page > 1 &&
                  prefetchRouterQuery({ limit, offset: Math.max(0, (page - 2) * limit) })
                }
                onTouchStart={() =>
                  page > 1 &&
                  prefetchRouterQuery({ limit, offset: Math.max(0, (page - 2) * limit) })
                }
                onClick={() =>
                  onPaginationChange({ limit, page: Math.max(1, page - 1) })
                }
                className="h-9 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>

              <span className="px-2 text-ink-muted tabular-nums whitespace-nowrap">
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                disabled={page >= totalPages}
                onMouseEnter={() =>
                  page < totalPages &&
                  prefetchRouterQuery({ limit, offset: page * limit })
                }
                onFocus={() =>
                  page < totalPages &&
                  prefetchRouterQuery({ limit, offset: page * limit })
                }
                onTouchStart={() =>
                  page < totalPages &&
                  prefetchRouterQuery({ limit, offset: page * limit })
                }
                onClick={() =>
                  onPaginationChange({ limit, page: Math.min(totalPages, page + 1) })
                }
                className="h-9 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Router Setup */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setSetupOpen((v) => !v)}
          aria-expanded={setupOpen}
          className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-2/40 transition-colors"
        >
          <span className="text-sm font-semibold text-ink">Router Setup Script</span>
          <ChevronDown
            className={`h-4 w-4 text-ink-muted transition-transform duration-150 ${
              setupOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {setupOpen && (
          <div className="border-t border-hairline">
            <div className="px-4 sm:px-5 py-2.5 bg-surface-2/40 flex items-center justify-between">
              <span className="text-xs font-mono text-ink-subtle">sync-config.sh</span>
              <button
                type="button"
                onClick={() => void handleCopySnippet()}
                className="h-9 sm:h-8 px-3 rounded-lg border border-hairline bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedSnippet ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-4 sm:p-5 overflow-x-auto font-mono text-xs leading-6 text-ink-muted bg-canvas/50">
              {setupSnippet}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
};
