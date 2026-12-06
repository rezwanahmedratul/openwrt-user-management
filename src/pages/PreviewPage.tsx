import React, { useEffect, useMemo, useState } from 'react';
import { diffLines } from 'diff';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { downloadTextFile, formatRelativeTime } from '../lib/format';
import { canPublish } from '../lib/rbac';
import type { Account, ConfigPreviewResponse, DraftStateSummary } from '../lib/types';

interface PreviewPageProps {
  account: Account;
  refreshNonce: number;
  onDraftStateChange: (next: DraftStateSummary) => void;
  onPublish: () => Promise<void>;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

type FileTab = 'firewall' | 'ethers';
type ViewMode = 'unified' | 'split' | 'draft' | 'published';

interface UnifiedDiffRow {
  type: 'context' | 'added' | 'removed' | 'hunk';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

function buildUnifiedRows(oldText: string, newText: string): UnifiedDiffRow[] {
  const parts = diffLines(oldText, newText);
  const rows: UnifiedDiffRow[] = [];
  let oldNum = 1;
  let newNum = 1;

  for (const part of parts) {
    const rawLines = part.value.split('\n');
    if (rawLines[rawLines.length - 1] === '') rawLines.pop();
    for (const line of rawLines) {
      if (part.added) {
        rows.push({ type: 'added', oldLine: null, newLine: newNum++, text: line });
      } else if (part.removed) {
        rows.push({ type: 'removed', oldLine: oldNum++, newLine: null, text: line });
      } else {
        rows.push({ type: 'context', oldLine: oldNum++, newLine: newNum++, text: line });
      }
    }
  }
  return rows;
}

function foldUnchangedRows(rows: UnifiedDiffRow[], contextLines = 3): UnifiedDiffRow[] {
  const changedIndices: number[] = [];
  rows.forEach((row, i) => {
    if (row.type === 'added' || row.type === 'removed') {
      changedIndices.push(i);
    }
  });
  if (changedIndices.length === 0) return rows;

  const keep = new Set<number>();
  for (const idx of changedIndices) {
    for (let j = Math.max(0, idx - contextLines); j <= Math.min(rows.length - 1, idx + contextLines); j++) {
      keep.add(j);
    }
  }

  const folded: UnifiedDiffRow[] = [];
  let skipped = 0;
  for (let i = 0; i < rows.length; i++) {
    if (keep.has(i)) {
      if (skipped > 0) {
        folded.push({
          type: 'hunk',
          oldLine: null,
          newLine: null,
          text: `… ${skipped} unchanged line${skipped === 1 ? '' : 's'} hidden …`,
        });
        skipped = 0;
      }
      folded.push(rows[i]);
    } else {
      skipped++;
    }
  }
  if (skipped > 0) {
    folded.push({
      type: 'hunk',
      oldLine: null,
      newLine: null,
      text: `… ${skipped} unchanged line${skipped === 1 ? '' : 's'} hidden …`,
    });
  }
  return folded;
}

export const PreviewPage: React.FC<PreviewPageProps> = ({
  account,
  refreshNonce,
  onDraftStateChange,
  onPublish,
  onNotify,
}) => {
  const [data, setData] = useState<ConfigPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fileTab, setFileTab] = useState<FileTab>('firewall');
  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [changesOnly, setChangesOnly] = useState(true);
  const [copied, setCopied] = useState(false);

  const publishAllowed = canPublish(account);

  useEffect(() => {
    let active = true;
    api
      .getConfigPreview()
      .then((res) => {
        if (!active) return;
        setData(res);
        onDraftStateChange(res.draftState);
      })
      .catch((err) => {
        onNotify(err instanceof ApiError ? err.message : 'Failed to load config preview', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshNonce]);

  const draftText = useMemo(() => {
    if (!data) return '';
    return fileTab === 'firewall' ? data.draft.firewallText : data.draft.ethersText;
  }, [data, fileTab]);

  const publishedText = useMemo(() => {
    if (!data?.published) return '';
    return fileTab === 'firewall' ? data.published.firewallText : data.published.ethersText;
  }, [data, fileTab]);

  const diffRows = useMemo(
    () => buildUnifiedRows(publishedText, draftText),
    [publishedText, draftText]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const r of diffRows) {
      if (r.type === 'added') added++;
      if (r.type === 'removed') removed++;
    }
    return { added, removed };
  }, [diffRows]);

  const visibleUnifiedRows = useMemo(() => {
    if (changesOnly && (stats.added > 0 || stats.removed > 0)) {
      return foldUnchangedRows(diffRows, 3);
    }
    return diffRows;
  }, [diffRows, changesOnly, stats.added, stats.removed]);

  const handleCopy = async () => {
    const content = viewMode === 'published' ? publishedText : draftText;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard access unavailable in this browser context', 'error');
    }
  };

  const handleDownload = () => {
    const content = viewMode === 'published' ? publishedText : draftText;
    downloadTextFile(fileTab === 'firewall' ? 'firewall' : 'ethers', content);
  };

  if (loading && !data) {
    return <div className="h-96 rounded-lg border border-hairline bg-surface animate-pulse" />;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Config Preview &amp; Diff
          </h1>
          <p className="text-sm text-ink-muted">
            Compare generated draft files against Published Config{' '}
            {data.published
              ? `v${data.published.version} (${formatRelativeTime(data.published.createdAt)})`
              : '(none yet)'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-9 px-3 rounded-md border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="h-9 px-3 rounded-md border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download</span>
          </button>
          {publishAllowed && data.hasChanges && (
            <button
              type="button"
              onClick={() => void onPublish()}
              className="h-9 px-3.5 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Publish v{(data.published?.version ?? 0) + 1}</span>
            </button>
          )}
        </div>
      </div>

      {/* File Tabs + View Mode + Checksum */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex items-center gap-4">
          {(['firewall', 'ethers'] as const).map((tab) => {
            const active = fileTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFileTab(tab)}
                className={`pb-2 -mb-[13px] border-b-2 text-sm font-mono font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-ink text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {tab === 'firewall' ? '/etc/config/firewall' : '/etc/ethers'}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs font-mono tabular-nums text-ink-muted">
            <span className="text-status-ok">+{stats.added}</span>
            {' / '}
            <span className="text-status-err">-{stats.removed}</span>
            {' · '}
            <span title={data.draft.hash}>sha256:{data.draft.hash.slice(0, 12)}</span>
          </div>

          {viewMode === 'unified' && (stats.added > 0 || stats.removed > 0) && (
            <button
              type="button"
              onClick={() => setChangesOnly((prev) => !prev)}
              className="h-8 px-2.5 rounded-md border border-hairline bg-surface text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {changesOnly ? 'Show full file' : 'Changes only'}
            </button>
          )}

          <div className="inline-flex items-center p-0.5 rounded-md border border-hairline bg-surface-2">
            {(
              [
                ['unified', 'Unified'],
                ['split', 'Split'],
                ['draft', 'Raw Draft'],
                ['published', 'Published'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`h-7 px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === key
                    ? 'bg-accent text-on-accent'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Code / Diff Surface */}
      <section className="border border-hairline rounded-lg bg-surface overflow-hidden">
        {viewMode === 'unified' && (
          <div className="overflow-x-auto font-mono text-xs leading-6">
            {visibleUnifiedRows.length === 0 ? (
              <div className="p-6 text-ink-muted">File is empty.</div>
            ) : (
              <table className="w-full border-collapse">
                <tbody>
                  {visibleUnifiedRows.map((row, idx) =>
                    row.type === 'hunk' ? (
                      <tr key={idx} className="bg-surface-2/80 border-y border-hairline">
                        <td
                          colSpan={4}
                          className="px-4 py-1 text-[11px] text-ink-subtle text-center select-none"
                        >
                          {row.text}
                        </td>
                      </tr>
                    ) : (
                      <tr
                        key={idx}
                        className={
                          row.type === 'added'
                            ? 'diff-add'
                            : row.type === 'removed'
                              ? 'diff-del'
                              : ''
                        }
                      >
                        <td className="w-10 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
                          {row.oldLine ?? ''}
                        </td>
                        <td className="w-10 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
                          {row.newLine ?? ''}
                        </td>
                        <td
                          className={`w-6 text-center select-none font-semibold ${
                            row.type === 'added'
                              ? 'text-status-ok'
                              : row.type === 'removed'
                                ? 'text-status-err'
                                : 'text-ink-subtle'
                          }`}
                        >
                          {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                        </td>
                        <td className="px-3 whitespace-pre text-ink">{row.text}</td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}

        {viewMode === 'split' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
            <div className="overflow-x-auto">
              <div className="px-4 py-2 border-b border-hairline bg-surface-2 text-xs font-medium text-ink-muted">
                Published (v{data.published?.version ?? 0})
              </div>
              <pre className="p-4 font-mono text-xs leading-6 text-ink-muted whitespace-pre">
                {publishedText || '(empty)'}
              </pre>
            </div>
            <div className="overflow-x-auto">
              <div className="px-4 py-2 border-b border-hairline bg-surface-2 text-xs font-medium text-ink">
                Current Draft {data.hasChanges ? '· Modified' : '· Unchanged'}
              </div>
              <pre className="p-4 font-mono text-xs leading-6 text-ink whitespace-pre">
                {draftText || '(empty)'}
              </pre>
            </div>
          </div>
        )}

        {(viewMode === 'draft' || viewMode === 'published') && (
          <div className="overflow-x-auto font-mono text-xs leading-6">
            <table className="w-full border-collapse">
              <tbody>
                {(viewMode === 'draft' ? draftText : publishedText)
                  .split('\n')
                  .map((line, i) => (
                    <tr key={i} className="hover:bg-surface-2/50">
                      <td className="w-12 px-3 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
                        {i + 1}
                      </td>
                      <td className="px-4 whitespace-pre text-ink">{line}</td>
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
