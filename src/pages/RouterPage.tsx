import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import {
  formatDiskFreeKB,
  formatRelativeTime,
  formatTimestamp,
  formatUptime,
} from '../lib/format';
import type {
  DraftStateSummary,
  PublishedConfig,
  RouterHeartbeat,
  RouterSyncLog,
} from '../lib/types';

interface RouterPageProps {
  refreshNonce: number;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

export const RouterPage: React.FC<RouterPageProps> = ({
  refreshNonce,
  onDraftStateChange,
  onNotify,
}) => {
  const [heartbeat, setHeartbeat] = useState<RouterHeartbeat | null>(null);
  const [syncLogs, setSyncLogs] = useState<RouterSyncLog[]>([]);
  const [latestPublished, setLatestPublished] = useState<PublishedConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const load = async () => {
    try {
      const res = await api.getAdminRouter();
      setHeartbeat(res.heartbeat);
      setSyncLogs(res.syncLogs);
      setLatestPublished(res.latestPublished);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Failed to load router status', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshNonce]);

  const handleSimulateSync = async () => {
    setSimulating(true);
    try {
      const res = await api.simulateRouterSync();
      setHeartbeat(res.heartbeat);
      setSyncLogs(res.syncLogs);
      setLatestPublished(res.latestPublished);
      onDraftStateChange(res.draftState);
      onNotify(`Router reported v${res.latestPublished?.version ?? 0} applied`);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Sync simulation failed', 'error');
    } finally {
      setSimulating(false);
    }
  };

  const panelUrl = typeof window !== 'undefined' ? window.location.origin : 'https://your-panel.example.com';
  const setupSnippet = `# 1. Copy scripts/sync-config.sh to your OpenWrt router
chmod +x /root/sync-config.sh

# 2. Configure environment in /etc/crontabs/root (runs every 5 minutes)
*/5 * * * * ACCESS_MANAGER_URL="${panelUrl}" ROUTER_SECRET="<YOUR_ROUTER_SECRET>" /root/sync-config.sh >> /tmp/sync-config.log 2>&1

# 3. Verify connectivity and send an immediate heartbeat
ACCESS_MANAGER_URL="${panelUrl}" ROUTER_SECRET="<YOUR_ROUTER_SECRET>" /root/sync-config.sh heartbeat`;

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(setupSnippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      onNotify('Clipboard unavailable in this browser context', 'error');
    }
  };

  if (loading) {
    return <div className="h-80 rounded-lg border border-hairline bg-surface animate-pulse" />;
  }

  const isSynced =
    heartbeat !== null &&
    latestPublished !== null &&
    heartbeat.configVersion === latestPublished.version;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Router &amp; Syncs
          </h1>
          <p className="text-sm text-ink-muted">
            Monitor OpenWrt heartbeat telemetry, applied config versions, and deployment rollback logs.
          </p>
        </div>

        <button
          type="button"
          disabled={simulating || !latestPublished}
          onClick={() => void handleSimulateSync()}
          className="h-9 px-3.5 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${simulating ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{simulating ? 'Syncing…' : 'Simulate Router Sync'}</span>
        </button>
      </div>

      {/* Telemetry Metric Strip */}
      <section aria-label="Router telemetry metrics" className="grid grid-cols-2 lg:grid-cols-4 border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="p-5 border-b lg:border-b-0 border-r border-hairline space-y-1">
          <div className="text-xs text-ink-muted">WAN &amp; Config</div>
          <div className="text-xl font-semibold text-ink tabular-nums">
            {heartbeat ? (heartbeat.wanStatus === 'online' ? 'Online' : 'Offline') : 'Unknown'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {heartbeat
              ? isSynced
                ? `v${heartbeat.configVersion} up to date`
                : `v${heartbeat.configVersion} (latest v${latestPublished?.version ?? 0})`
              : 'No heartbeat yet'}
          </div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-hairline space-y-1">
          <div className="text-xs text-ink-muted">Uptime</div>
          <div className="text-xl font-semibold text-ink tabular-nums">
            {heartbeat ? formatUptime(heartbeat.uptime) : '—'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {heartbeat ? `Seen ${formatRelativeTime(heartbeat.createdAt)}` : '—'}
          </div>
        </div>

        <div className="p-5 border-r border-hairline space-y-1">
          <div className="text-xs text-ink-muted">CPU &amp; Memory</div>
          <div className="text-xl font-semibold font-mono text-ink tabular-nums">
            {heartbeat ? `${heartbeat.cpuUsage.toFixed(2)} · ${heartbeat.memoryUsage.toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {heartbeat ? `Disk free ${formatDiskFreeKB(heartbeat.diskFree)}` : '—'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-ink-muted">Connected Clients</div>
          <div className="text-xl font-semibold text-ink tabular-nums">
            {heartbeat ? heartbeat.clientCount : '—'}
          </div>
          <div className="text-xs text-ink-subtle truncate">
            {heartbeat ? heartbeat.openwrtVersion : '—'}
          </div>
        </div>
      </section>

      {heartbeat?.lastError && (
        <div className="rounded-md border border-status-err/40 bg-surface-2 px-4 py-3 text-xs text-status-err">
          Last reported router error: {heartbeat.lastError}
        </div>
      )}

      {/* Sync History Table */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">Deployment &amp; Rollback Log</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Reports received on <code className="font-mono">POST /api/config/status</code> from the router script.
            </p>
          </div>
          <span className="text-xs text-ink-subtle tabular-nums">{syncLogs.length} events</span>
        </div>

        {syncLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No router sync deployments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-hairline bg-surface-2 text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Error / Notes</th>
                  <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {syncLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-surface-2/50">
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
                    <td className="py-3 px-4 text-ink-muted">
                      {log.error ?? 'Verified SHA-256 and reloaded firewall + dnsmasq'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-ink-subtle tabular-nums whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Router Script Setup Snippet */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">OpenWrt Crontab Setup</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Uses <code className="font-mono">Authorization: Bearer $ROUTER_SECRET</code> for version polling, config downloads, and automatic rollback.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySnippet()}
            className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedSnippet ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre className="p-5 overflow-x-auto font-mono text-xs leading-6 text-ink-muted bg-canvas/60">
          {setupSnippet}
        </pre>
      </section>
    </div>
  );
};
