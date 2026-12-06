import React, { useMemo, useState } from 'react';
import { diffLines } from 'diff';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { downloadTextFile, formatRelativeTime } from '../lib/format';
import { canPublish, isAdmin } from '../lib/rbac';
import type {
  Account,
  ConfigPreviewResponse,
  DraftStateSummary,
  PublishedConfig,
  PublishedConfigMeta,
} from '../lib/types';

interface PreviewPageProps {
  account: Account;
  data: ConfigPreviewResponse;
  versions: PublishedConfigMeta[];
  draftState: DraftStateSummary;
  busyAction: 'undo' | 'redo' | 'publish' | 'apply' | null;
  onPublish: () => Promise<void>;
  onApplyVersion: (version: number) => Promise<void>;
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
    for (
      let j = Math.max(0, idx - contextLines);
      j <= Math.min(rows.length - 1, idx + contextLines);
      j++
    ) {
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
          text: `${skipped} unchanged line${skipped === 1 ? '' : 's'}`,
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
      text: `${skipped} unchanged line${skipped === 1 ? '' : 's'}`,
    });
  }
  return folded;
}

export const PreviewPage: React.FC<PreviewPageProps> = ({
  account,
  data,
  versions,
  draftState,
  busyAction,
  onPublish,
  onApplyVersion,
  onNotify,
}) => {
  const [fileTab, setFileTab] = useState<FileTab>('firewall');
  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [changesOnly, setChangesOnly] = useState(true);
  const [copied, setCopied] = useState(false);

  const [inspectedVersion, setInspectedVersion] = useState<PublishedConfig | null>(null);
  const [loadingVersionNum, setLoadingVersionNum] = useState<number | null>(null);
  const [confirmApplyMeta, setConfirmApplyMeta] = useState<PublishedConfigMeta | null>(null);

  const admin = isAdmin(account);
  const publishAllowed = canPublish(account);
  const liveVersionNumber = data.published?.version ?? 0;

  const baselineVersionNumber = inspectedVersion?.version ?? data.published?.version ?? 0;
  const isComparingHistorical =
    inspectedVersion !== null && inspectedVersion.version !== liveVersionNumber;

  const draftText = useMemo(
    () => (fileTab === 'firewall' ? data.draft.firewallText : data.draft.ethersText),
    [data, fileTab]
  );

  const baselineText = useMemo(() => {
    if (inspectedVersion) {
      return fileTab === 'firewall'
        ? inspectedVersion.firewallText
        : inspectedVersion.ethersText;
    }
    if (!data.published) return '';
    return fileTab === 'firewall' ? data.published.firewallText : data.published.ethersText;
  }, [data, fileTab, inspectedVersion]);

  const diffRows = useMemo(
    () => buildUnifiedRows(baselineText, draftText),
    [baselineText, draftText]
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
    const content = viewMode === 'published' ? baselineText : draftText;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'error');
    }
  };

  const handleDownload = () => {
    const content = viewMode === 'published' ? baselineText : draftText;
    downloadTextFile(fileTab === 'firewall' ? 'firewall' : 'ethers', content);
  };

  const handleInspectVersion = async (version: number) => {
    if (version === liveVersionNumber) {
      setInspectedVersion(null);
      return;
    }
    setLoadingVersionNum(version);
    try {
      const res = await api.getConfigVersion(version);
      setInspectedVersion(res.version);
      if (viewMode === 'draft') {
        setViewMode('unified');
      }
    } catch (err) {
      onNotify(
        err instanceof ApiError ? err.message : `Unable to load v${version}`,
        'error'
      );
    } finally {
      setLoadingVersionNum(null);
    }
  };

  const handleConfirmApply = async () => {
    if (!confirmApplyMeta) return;
    const targetVersion = confirmApplyMeta.version;
    try {
      await onApplyVersion(targetVersion);
      setInspectedVersion(null);
      setConfirmApplyMeta(null);
    } catch {
      // Notification handled by AppContext
    }
  };

  const hasPendingDraft =
    draftState.hasUnpublishedChanges ||
    draftState.pendingActionCount > 0 ||
    draftState.canUndo ||
    draftState.canRedo;

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="hidden lg:block text-2xl font-semibold tracking-tight text-ink">
            Config
          </h1>
          <span className="text-xs text-ink-subtle tabular-nums">
            {data.published
              ? `Published v${data.published.version}${
                  data.published.publishedByName ? ` by ${data.published.publishedByName}` : ''
                } · ${formatRelativeTime(data.published.createdAt)}`
              : 'Not published yet'}
          </span>
          {isComparingHistorical && (
            <button
              type="button"
              onClick={() => setInspectedVersion(null)}
              className="text-xs font-medium text-ink underline underline-offset-4 hover:text-ink-muted whitespace-nowrap"
            >
              Comparing v{baselineVersionNumber} vs Draft · Reset to Live
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          {publishAllowed && data.hasChanges && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onPublish()}
              className="col-span-2 sm:col-span-1 sm:order-3 h-12 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-sm sm:text-xs font-semibold hover:bg-accent-hover disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span>Publish v{(data.published?.version ?? 0) + 1}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="sm:order-1 h-11 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="sm:order-2 h-11 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download</span>
          </button>
        </div>
      </div>

      {/* File Selector + Diff Mode Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 lg:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2">
          {(['firewall', 'ethers'] as const).map((tab) => {
            const active = fileTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFileTab(tab)}
                className={`h-10 lg:h-8 px-3.5 rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab === 'firewall' ? 'firewall' : 'ethers'}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
          <div className="text-xs font-mono tabular-nums text-ink-muted">
            <span className="text-status-ok">+{stats.added}</span>
            {' / '}
            <span className="text-status-err">-{stats.removed}</span>
            {' · '}
            <span title={data.draft.hash}>{data.draft.hash.slice(0, 10)}</span>
          </div>

          {viewMode === 'unified' && (stats.added > 0 || stats.removed > 0) && (
            <button
              type="button"
              onClick={() => setChangesOnly((prev) => !prev)}
              className="h-9 lg:h-8 px-3 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              {changesOnly ? 'Full file' : 'Changes only'}
            </button>
          )}

          <div className="w-full sm:w-auto grid grid-cols-3 lg:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2">
            {(
              [
                ['unified', 'Diff'],
                ['split', 'Split'],
                ['draft', 'Draft'],
                ['published', isComparingHistorical ? `v${baselineVersionNumber}` : 'Live'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={`${key === 'split' ? 'hidden lg:inline-flex' : 'inline-flex'} items-center justify-center h-9 lg:h-7 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 py-2.5 border-b border-hairline bg-surface-2/50 flex items-center justify-between text-xs font-mono text-ink-muted">
          <span>{fileTab === 'firewall' ? '/etc/config/firewall' : '/etc/ethers'}</span>
          <span>
            {isComparingHistorical
              ? `v${baselineVersionNumber} → Draft`
              : data.hasChanges
                ? 'Modified'
                : 'Synced'}
          </span>
        </div>

        {viewMode === 'unified' && (
          <div className="overflow-x-auto font-mono text-xs leading-6">
            {visibleUnifiedRows.length === 0 ? (
              <div className="p-6 text-ink-muted">Empty file.</div>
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
                        <td className="w-9 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
                          {row.oldLine ?? ''}
                        </td>
                        <td className="w-9 px-2 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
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
              <div className="px-4 py-2 border-b border-hairline bg-surface-2/50 text-xs font-medium text-ink-muted">
                {isComparingHistorical ? `Version v${baselineVersionNumber}` : `Live (v${liveVersionNumber})`}
              </div>
              <pre className="p-4 font-mono text-xs leading-6 text-ink-muted whitespace-pre">
                {baselineText || '(empty)'}
              </pre>
            </div>
            <div className="overflow-x-auto">
              <div className="px-4 py-2 border-b border-hairline bg-surface-2/50 text-xs font-medium text-ink">
                Draft {data.hasChanges ? '· Modified' : ''}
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
                {(viewMode === 'draft' ? draftText : baselineText)
                  .split('\n')
                  .map((line, i) => (
                    <tr key={i} className="hover:bg-surface-2/40">
                      <td className="w-11 px-3 text-right select-none text-ink-subtle border-r border-hairline tabular-nums">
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

      {/* Published Config Version History */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Published Versions</h2>
            <p className="text-xs text-ink-subtle mt-0.5">
              Inspect past configurations or restore a previous version as a new release.
            </p>
          </div>
          <span className="text-xs text-ink-subtle tabular-nums whitespace-nowrap">
            {versions.length} version{versions.length === 1 ? '' : 's'}
          </span>
        </div>

        {versions.length === 0 ? (
          <div className="p-6 text-xs text-ink-muted">No published versions yet.</div>
        ) : (
          <div className="divide-y divide-hairline">
            {versions.map((v) => {
              const isLive = v.version === liveVersionNumber;
              const isInspected = baselineVersionNumber === v.version;
              const canApplyThisVersion =
                admin &&
                Boolean(v.restorable) &&
                (!isLive || hasPendingDraft);

              return (
                <div
                  key={v.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono font-semibold text-ink tabular-nums">
                        v{v.version}
                      </span>
                      {isLive && (
                        <span className="font-medium text-status-ok">Live</span>
                      )}
                      {v.restoredFromVersion && (
                        <>
                          <span aria-hidden="true" className="text-ink-subtle">
                            ·
                          </span>
                          <span className="text-ink-muted tabular-nums">
                            Restored from v{v.restoredFromVersion}
                          </span>
                        </>
                      )}
                      {!v.restorable && (
                        <>
                          <span aria-hidden="true" className="text-ink-subtle">
                            ·
                          </span>
                          <span className="text-ink-subtle">View only (pre-snapshot)</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-ink-subtle flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                      <span className="font-mono" title={v.hash}>
                        {v.hash.slice(0, 10)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{v.publishedByName ?? v.publishedByLabel ?? 'Deleted account'}</span>
                      <span aria-hidden="true">·</span>
                      <span title={v.createdAt}>{formatRelativeTime(v.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingVersionNum === v.version}
                      onClick={() => void handleInspectVersion(v.version)}
                      className={`h-10 sm:h-8 px-3 rounded-xl border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        isInspected
                          ? 'border-accent bg-accent text-on-accent font-semibold hover:bg-accent-hover'
                          : 'border-hairline-strong bg-surface text-ink font-medium hover:bg-surface-hover'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {loadingVersionNum === v.version
                          ? 'Loading…'
                          : isInspected
                            ? 'Comparing'
                            : 'Inspect'}
                      </span>
                    </button>

                    {admin && (
                      <button
                        type="button"
                        disabled={!canApplyThisVersion || busyAction !== null}
                        title={
                          !v.restorable
                            ? 'This legacy version has no restorable state snapshot'
                            : isLive && !hasPendingDraft
                              ? 'Already the active live configuration'
                              : `Restore v${v.version} as v${liveVersionNumber + 1}`
                        }
                        onClick={() => setConfirmApplyMeta(v)}
                        className="h-10 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Apply</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Confirm Apply Previous Version Modal */}
      {confirmApplyMeta && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => busyAction !== 'apply' && setConfirmApplyMeta(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Apply config v${confirmApplyMeta.version}`}
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-surface border border-hairline-strong shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink tabular-nums">
                Apply Config v{confirmApplyMeta.version}?
              </h2>
              <button
                type="button"
                disabled={busyAction === 'apply'}
                onClick={() => setConfirmApplyMeta(null)}
                aria-label="Close confirmation"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-40"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-ink-muted leading-relaxed">
              <p>
                This will restore all <strong className="text-ink">DEVICE</strong>s,{' '}
                <strong className="text-ink">Group</strong>s, schedules,{' '}
                <strong className="text-ink">Base Firewall Template</strong>, and{' '}
                <strong className="text-ink">Allow All Mode</strong> to the exact state of{' '}
                <span className="font-mono text-ink">v{confirmApplyMeta.version}</span>, and
                immediately publish <span className="font-mono text-ink">v{liveVersionNumber + 1}</span>{' '}
                for your OpenWrt router to apply.
              </p>

              {hasPendingDraft && (
                <div className="p-3 rounded-xl border border-hairline-strong bg-surface-2 flex items-start gap-2.5 text-status-warn">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    You have {draftState.pendingActionCount} pending unpublished draft change
                    {draftState.pendingActionCount === 1 ? '' : 's'} (and undo/redo history).
                    Applying v{confirmApplyMeta.version} will discard them.
                  </span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex items-center justify-end gap-2 pb-safe-sheet sm:pb-3.5">
              <button
                type="button"
                disabled={busyAction === 'apply'}
                onClick={() => setConfirmApplyMeta(null)}
                className="h-10 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'apply'}
                onClick={() => void handleConfirmApply()}
                className="h-10 sm:h-9 px-4 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {busyAction === 'apply'
                    ? 'Applying…'
                    : `Apply as v${liveVersionNumber + 1}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
