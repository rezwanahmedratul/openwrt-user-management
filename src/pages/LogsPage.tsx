import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { formatTimestamp } from '../lib/format';
import type { AuditLog } from '../lib/types';

interface LogsPageProps {
  refreshNonce: number;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

const TARGET_FILTERS = [
  'ALL',
  'Device',
  'Group',
  'PublishedConfig',
  'DraftAction',
  'RouterSettings',
  'Account',
] as const;

function summarizeDetails(details: Record<string, unknown>): string {
  const entries = Object.entries(details).filter(
    ([, val]) => val !== null && val !== undefined && val !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .map(([key, val]) => {
      const formatted = Array.isArray(val) ? val.join(', ') : String(val);
      return `${key}: ${formatted}`;
    })
    .join(' · ');
}

export const LogsPage: React.FC<LogsPageProps> = ({ refreshNonce, onNotify }) => {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [targetType, setTargetType] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      api
        .getAdminLogs({ limit: 100, targetType, search })
        .then((res) => {
          if (!active) return;
          setItems(res.items);
          setTotal(res.total);
        })
        .catch((err) => {
          onNotify(err instanceof ApiError ? err.message : 'Failed to load audit logs', 'error');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refreshNonce, targetType, search]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Admin Logs</h1>
        <p className="text-sm text-ink-muted">
          Chronological audit trail of draft edits, undo/redo operations, account invites, and config publishes.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-ink-subtle absolute left-3 top-2.5 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, actor, or details…"
            aria-label="Filter audit logs"
            className="w-full h-9 pl-9 pr-3 rounded-md border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {TARGET_FILTERS.map((filter) => {
            const active = targetType === filter;
            return (
              <button
                key={filter}
                type="button"
                onClick={() => setTargetType(filter)}
                className={`h-8 px-2.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                {filter === 'ALL' ? `All (${total})` : filter}
              </button>
            );
          })}
        </div>
      </div>

      {/* Audit Table */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-ink-muted">Loading audit logs…</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No audit events match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-hairline bg-surface-2 text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Actor</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Target</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {items.map((entry) => (
                  <tr key={entry.id} className="hover:bg-surface-2/50">
                    <td className="py-3 px-4 font-mono text-ink-subtle tabular-nums whitespace-nowrap">
                      {formatTimestamp(entry.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-ink">{entry.actorName ?? 'Operator'}</div>
                      <div className="text-[11px] font-mono text-ink-subtle">
                        {entry.actorEmail ?? ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-ink whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-3 px-4 text-ink-muted whitespace-nowrap">
                      {entry.targetType}
                    </td>
                    <td className="py-3 px-4 text-ink-muted max-w-md truncate">
                      {summarizeDetails(entry.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
