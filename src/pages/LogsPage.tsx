import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { formatTimestamp } from '../lib/format';
import { prefetchLogsQuery, scheduleIdle } from '../lib/prefetch';
import type { AuditLog } from '../lib/types';

interface LogsPageProps {
  data: { items: AuditLog[]; total: number };
  targetType: string;
  search: string;
  limit: number;
  page: number;
  onFilterChange: (next: {
    targetType?: string;
    search?: string;
    limit?: number;
    page?: number;
  }) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100] as const;

const TARGET_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'Device', label: 'Devices' },
  { value: 'Group', label: 'Groups' },
  { value: 'PublishedConfig', label: 'Config' },
  { value: 'DraftAction', label: 'Drafts' },
  { value: 'RouterSettings', label: 'Settings' },
  { value: 'Account', label: 'Accounts' },
];

const TARGET_LABELS: Record<string, string> = {
  Device: 'Device',
  Group: 'Group',
  PublishedConfig: 'Config',
  DraftAction: 'Draft',
  RouterSettings: 'Settings',
  Account: 'Account',
};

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

export const LogsPage: React.FC<LogsPageProps> = ({
  data,
  targetType,
  search,
  limit,
  page,
  onFilterChange,
}) => {
  const [searchInput, setSearchInput] = useState(search);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    if (searchInput === search) return;
    const timer = window.setTimeout(() => {
      onFilterChange({ targetType, search: searchInput, limit, page: 1 });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput, search, targetType, limit, onFilterChange]);

  const { items, total } = data;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min((page - 1) * limit + items.length, total);

  useEffect(() => {
    if (page >= totalPages) return;
    return scheduleIdle(() => {
      prefetchLogsQuery({
        limit,
        offset: page * limit,
        targetType,
        search: searchInput,
      });
    }, 1000);
  }, [page, totalPages, limit, targetType, searchInput]);

  return (
    <div className="space-y-5 lg:space-y-6">
      <div className="hidden md:flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Audit Log</h1>
        <span className="text-xs text-ink-subtle tabular-nums">{total} events</span>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 md:max-w-sm">
          <Search
            className="h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search logs…"
            aria-label="Filter audit logs"
            className="w-full h-11 md:h-9 pl-10 pr-3.5 rounded-xl border border-hairline-strong bg-surface text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
          {TARGET_FILTERS.map((filter) => {
            const active = targetType === filter.value;
            const prefetchFilter = () =>
              prefetchLogsQuery({
                limit,
                offset: 0,
                targetType: filter.value,
                search: searchInput,
              });
            return (
              <button
                key={filter.value}
                type="button"
                onMouseEnter={prefetchFilter}
                onFocus={prefetchFilter}
                onTouchStart={prefetchFilter}
                onClick={() =>
                  onFilterChange({ targetType: filter.value, search: searchInput, limit, page: 1 })
                }
                className={`h-10 md:h-8 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-hairline bg-surface text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                {filter.value === 'ALL'
                  ? targetType === 'ALL'
                    ? `All (${total})`
                    : 'All'
                  : filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Log List / Table */}
      <section className="rounded-2xl card-surface overflow-hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">No matching events.</div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-surface-2/60 text-ink-muted">
                    <th className="py-3 px-4 font-medium">Time</th>
                    <th className="py-3 px-4 font-medium">Account</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {items.map((entry) => {
                    const displayActor =
                      entry.actorName ?? entry.actorLabel ?? 'Deleted account';
                    const isDeletedActor = entry.actorId === null;
                    return (
                      <tr key={entry.id} className="hover:bg-surface-2/40">
                        <td className="py-3 px-4 font-mono text-ink-subtle tabular-nums whitespace-nowrap">
                          {formatTimestamp(entry.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-ink">{displayActor}</div>
                          {entry.actorEmail ? (
                            <div className="text-[11px] font-mono text-ink-subtle">
                              {entry.actorEmail}
                            </div>
                          ) : isDeletedActor ? (
                            <div className="text-[11px] text-ink-subtle">Deleted account</div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium text-ink whitespace-nowrap">
                          {entry.action}
                        </td>
                        <td className="py-3 px-4 text-ink-muted whitespace-nowrap">
                          {TARGET_LABELS[entry.targetType] ?? entry.targetType}
                        </td>
                        <td className="py-3 px-4 text-ink-muted max-w-xs md:max-w-sm lg:max-w-md truncate">
                          {summarizeDetails(entry.details)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked List */}
            <div className="md:hidden divide-y divide-hairline">
              {items.map((entry) => {
                const detailText = summarizeDetails(entry.details);
                const displayActor =
                  entry.actorName ?? entry.actorLabel ?? 'Deleted account';
                return (
                  <div key={entry.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-ink break-all">
                        {entry.action}
                      </span>
                      <span className="text-[11px] font-mono text-ink-subtle tabular-nums whitespace-nowrap shrink-0">
                        {formatTimestamp(entry.createdAt)}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted">
                      {displayActor}
                      {entry.actorId === null ? ' (deleted)' : ''} ·{' '}
                      {TARGET_LABELS[entry.targetType] ?? entry.targetType}
                    </div>
                    {detailText !== '—' && (
                      <div className="text-xs text-ink-subtle break-words">{detailText}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Pagination Footer */}
        {(total > 0 || page > 1) && (
          <div className="px-4 sm:px-5 py-3 border-t border-hairline bg-surface-2/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
              <span className="text-ink-subtle tabular-nums">
                {total === 0 ? '0 events' : `Showing ${startIndex}–${endIndex} of ${total}`}
              </span>
              <label className="inline-flex items-center gap-2 text-ink-muted">
                <span>Show</span>
                <select
                  aria-label="Logs per page"
                  value={limit}
                  onChange={(e) =>
                    onFilterChange({
                      targetType,
                      search: searchInput,
                      limit: Number(e.target.value),
                      page: 1,
                    })
                  }
                  className="h-8 rounded-lg border border-hairline-strong bg-canvas px-2 text-xs text-ink tabular-nums"
                >
                  {PAGE_LIMIT_OPTIONS.map((opt) => (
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
                  prefetchLogsQuery({
                    limit,
                    offset: Math.max(0, (page - 2) * limit),
                    targetType,
                    search: searchInput,
                  })
                }
                onFocus={() =>
                  page > 1 &&
                  prefetchLogsQuery({
                    limit,
                    offset: Math.max(0, (page - 2) * limit),
                    targetType,
                    search: searchInput,
                  })
                }
                onTouchStart={() =>
                  page > 1 &&
                  prefetchLogsQuery({
                    limit,
                    offset: Math.max(0, (page - 2) * limit),
                    targetType,
                    search: searchInput,
                  })
                }
                onClick={() =>
                  onFilterChange({
                    targetType,
                    search: searchInput,
                    limit,
                    page: Math.max(1, page - 1),
                  })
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
                  prefetchLogsQuery({
                    limit,
                    offset: page * limit,
                    targetType,
                    search: searchInput,
                  })
                }
                onFocus={() =>
                  page < totalPages &&
                  prefetchLogsQuery({
                    limit,
                    offset: page * limit,
                    targetType,
                    search: searchInput,
                  })
                }
                onTouchStart={() =>
                  page < totalPages &&
                  prefetchLogsQuery({
                    limit,
                    offset: page * limit,
                    targetType,
                    search: searchInput,
                  })
                }
                onClick={() =>
                  onFilterChange({
                    targetType,
                    search: searchInput,
                    limit,
                    page: Math.min(totalPages, page + 1),
                  })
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
    </div>
  );
};
