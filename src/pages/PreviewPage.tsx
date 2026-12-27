import React, { useEffect, useMemo, useRef, useState } from 'react';
import { diffLines } from 'diff';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  GitCompare,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { downloadTextFile, formatRelativeTime } from '../lib/format';
import {
  prefetchConfigVersion,
  prefetchConfigVersionsTab,
  scheduleIdle,
} from '../lib/prefetch';
import { useDialogA11y } from '../lib/ui-hooks';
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
  previousPublished?: PublishedConfig | null;
  draftState: DraftStateSummary;
  busyAction: 'undo' | 'redo' | 'publish' | 'apply' | null;
  onPublish: () => Promise<void>;
  onApplyVersion: (version: number) => Promise<void>;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

type FileTab = 'firewall' | 'ethers';
type CardTab = FileTab | 'versions';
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
  previousPublished = null,
  draftState,
  busyAction,
  onPublish,
  onApplyVersion,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<CardTab>('firewall');
  const [lastConfigTab, setLastConfigTab] = useState<FileTab>('firewall');
  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [changesOnly, setChangesOnly] = useState(true);
  const [copied, setCopied] = useState(false);

  const [inspectedVersion, setInspectedVersion] = useState<PublishedConfig | null>(null);
  const [loadingVersionNum, setLoadingVersionNum] = useState<number | null>(null);
  const [confirmApplyMeta, setConfirmApplyMeta] = useState<PublishedConfigMeta | null>(null);
  const [versionDiffModal, setVersionDiffModal] = useState<{
    previousVersion: PublishedConfig;
    currentVersion: PublishedConfig;
  } | null>(null);
  const [versionDiffTab, setVersionDiffTab] = useState<FileTab>('firewall');
  const [loadingDiffVersionNum, setLoadingDiffVersionNum] = useState<number | null>(null);
  const [copiedVersionDiff, setCopiedVersionDiff] = useState(false);

  const admin = isAdmin(account);
  const publishAllowed = canPublish(account);
  const liveVersionNumber = data.published?.version ?? 0;

  useEffect(() => {
    const cancel = scheduleIdle(() => {
      const candidates = versions
        .filter((v) => v.version !== liveVersionNumber)
        .slice(0, 2);
      for (const meta of candidates) {
        prefetchConfigVersion(meta.version);
      }
    }, 1000);
    return cancel;
  }, [versions, liveVersionNumber]);

  const baselineVersionNumber = inspectedVersion?.version ?? data.published?.version ?? 0;
  const isComparingHistorical =
    inspectedVersion !== null && inspectedVersion.version !== liveVersionNumber;
  const applyDialogRef = useRef<HTMLDivElement>(null);
  const diffDialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(
    Boolean(confirmApplyMeta),
    () => setConfirmApplyMeta(null),
    applyDialogRef,
    busyAction === 'apply'
  );
  useDialogA11y(
    Boolean(versionDiffModal),
    () => setVersionDiffModal(null),
    diffDialogRef,
    false
  );

  const activeFile: FileTab = activeTab === 'ethers' ? 'ethers' : lastConfigTab;

  const selectTab = (tab: CardTab) => {
    setActiveTab(tab);
    if (tab === 'firewall' || tab === 'ethers') {
      setLastConfigTab(tab);
    }
  };

  const draftText = useMemo(
    () => (activeFile === 'firewall' ? data.draft.firewallText : data.draft.ethersText),
    [data, activeFile]
  );

  const currentPublishedText = useMemo(() => {
    if (!data.published) return '';
    return activeFile === 'firewall' ? data.published.firewallText : data.published.ethersText;
  }, [data, activeFile]);

  const baselineText = useMemo(() => {
    if (inspectedVersion) {
      return activeFile === 'firewall'
        ? inspectedVersion.firewallText
        : inspectedVersion.ethersText;
    }
    return currentPublishedText;
  }, [activeFile, inspectedVersion, currentPublishedText]);

  const compareOldText = useMemo(() => {
    if (inspectedVersion) {
      return activeFile === 'firewall'
        ? inspectedVersion.firewallText
        : inspectedVersion.ethersText;
    }
    if (data.hasChanges) {
      return currentPublishedText;
    }
    if (previousPublished) {
      return activeFile === 'firewall'
        ? previousPublished.firewallText
        : previousPublished.ethersText;
    }
    return currentPublishedText;
  }, [activeFile, inspectedVersion, data.hasChanges, currentPublishedText, previousPublished]);

  const compareNewText = useMemo(() => {
    if (data.hasChanges || !data.published) {
      return draftText;
    }
    return currentPublishedText;
  }, [data.hasChanges, data.published, draftText, currentPublishedText]);

  const comparisonMeta = useMemo(() => {
    if (isComparingHistorical) {
      return {
        oldLabel: `Version v${baselineVersionNumber}`,
        newLabel: data.hasChanges ? 'Draft' : `Current (v${liveVersionNumber})`,
        summary: `v${baselineVersionNumber} → ${data.hasChanges ? 'Draft' : `v${liveVersionNumber}`}`,
      };
    }
    if (data.hasChanges) {
      return {
        oldLabel: `Current (v${liveVersionNumber})`,
        newLabel: 'Draft · Unsaved changes',
        summary: `v${liveVersionNumber} → Draft`,
      };
    }
    if (previousPublished && data.published) {
      return {
        oldLabel: `Previous (v${previousPublished.version})`,
        newLabel: `Current (v${data.published.version})`,
        summary: `v${previousPublished.version} → v${data.published.version}`,
      };
    }
    return {
      oldLabel: `Current (v${liveVersionNumber})`,
      newLabel: 'Draft',
      summary: null,
    };
  }, [
    isComparingHistorical,
    baselineVersionNumber,
    data.hasChanges,
    data.published,
    liveVersionNumber,
    previousPublished,
  ]);

  const shouldComputeDiff =
    activeTab !== 'versions' && (viewMode === 'unified' || viewMode === 'split');

  const diffRows = useMemo(
    () => (shouldComputeDiff ? buildUnifiedRows(compareOldText, compareNewText) : []),
    [shouldComputeDiff, compareOldText, compareNewText]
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
    if (changesOnly) {
      if (stats.added === 0 && stats.removed === 0) {
        return [];
      }
      return foldUnchangedRows(diffRows, 2);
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
    downloadTextFile(activeFile === 'firewall' ? 'firewall' : 'ethers', content);
  };

  const handleCompareVersion = async (version: number) => {
    if (version === liveVersionNumber) {
      setInspectedVersion(null);
      setViewMode('published');
      setActiveTab(lastConfigTab);
      return;
    }
    if (inspectedVersion?.version === version) {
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
      setActiveTab(lastConfigTab);
    } catch (err) {
      onNotify(
        err instanceof ApiError ? err.message : `Unable to load v${version}`,
        'error'
      );
    } finally {
      setLoadingVersionNum(null);
    }
  };

  const handleOpenVersionDiff = async (version: number, previousVersion: number) => {
    setLoadingDiffVersionNum(version);
    try {
      const [prevRes, currRes] = await Promise.all([
        api.getConfigVersion(previousVersion),
        api.getConfigVersion(version),
      ]);
      setVersionDiffTab(lastConfigTab);
      setCopiedVersionDiff(false);
      setVersionDiffModal({
        previousVersion: prevRes.version,
        currentVersion: currRes.version,
      });
    } catch (err) {
      onNotify(
        err instanceof ApiError
          ? err.message
          : `Unable to diff v${previousVersion} → v${version}`,
        'error'
      );
    } finally {
      setLoadingDiffVersionNum(null);
    }
  };

  const versionDiffData = useMemo(() => {
    if (!versionDiffModal) return null;
    const oldText =
      versionDiffTab === 'firewall'
        ? versionDiffModal.previousVersion.firewallText
        : versionDiffModal.previousVersion.ethersText;
    const newText =
      versionDiffTab === 'firewall'
        ? versionDiffModal.currentVersion.firewallText
        : versionDiffModal.currentVersion.ethersText;
    const rawRows = buildUnifiedRows(oldText, newText);
    let added = 0;
    let removed = 0;
    for (const r of rawRows) {
      if (r.type === 'added') added++;
      else if (r.type === 'removed') removed++;
    }
    const foldedRows = added === 0 && removed === 0 ? [] : foldUnchangedRows(rawRows, 3);
    return { foldedRows, added, removed };
  }, [versionDiffModal, versionDiffTab]);

  const handleCopyVersionDiff = async () => {
    if (!versionDiffData) return;
    const text =
      versionDiffData.foldedRows.length === 0
        ? '(no changes)'
        : versionDiffData.foldedRows
            .map((r) => {
              if (r.type === 'hunk') return `⋯ ${r.text}`;
              const prefix = r.type === 'added' ? '+' : r.type === 'removed' ? '-' : ' ';
              return `${prefix} ${r.text}`;
            })
            .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVersionDiff(true);
      window.setTimeout(() => setCopiedVersionDiff(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'error');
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
    <div className="space-y-4 lg:space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="hidden md:block text-2xl font-semibold tracking-tight text-ink">
            Config
          </h1>
          {isComparingHistorical && (
            <button
              type="button"
              onClick={() => setInspectedVersion(null)}
              className="text-xs font-medium text-ink underline underline-offset-4 hover:text-ink-muted whitespace-nowrap"
            >
              Comparing v{baselineVersionNumber} · Back to current
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeTab !== 'versions' && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-10 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                className="h-10 sm:h-9 px-3.5 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download</span>
              </button>
            </>
          )}
          {publishAllowed && data.hasChanges && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void onPublish()}
              className="h-10 sm:h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Publish v{(data.published?.version ?? 0) + 1}</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified Single Card: Firewall, Ethers, Versions */}
      <section className="rounded-2xl card-surface overflow-hidden">
        <div className="px-3 sm:px-4 py-2.5 border-b border-hairline bg-surface-2/50 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Config sections"
            className="grid grid-cols-3 md:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2"
          >
            {(
              [
                { id: 'firewall', label: 'Firewall' },
                { id: 'ethers', label: 'Ethers' },
                { id: 'versions', label: `Versions (${versions.length})` },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onMouseEnter={
                    tab.id === 'versions'
                      ? () => prefetchConfigVersionsTab(liveVersionNumber)
                      : undefined
                  }
                  onFocus={
                    tab.id === 'versions'
                      ? () => prefetchConfigVersionsTab(liveVersionNumber)
                      : undefined
                  }
                  onTouchStart={
                    tab.id === 'versions'
                      ? () => prefetchConfigVersionsTab(liveVersionNumber)
                      : undefined
                  }
                  onClick={() => selectTab(tab.id)}
                  className={`h-9 md:h-8 px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-surface text-ink shadow-xs font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab !== 'versions' && (
            <div className="flex flex-wrap items-center justify-between md:justify-end gap-2">
              {stats.added > 0 || stats.removed > 0 ? (
                <div className="flex items-center gap-2 text-xs tabular-nums text-ink-muted">
                  {comparisonMeta.summary && (
                    <span className="text-ink-subtle">{comparisonMeta.summary}</span>
                  )}
                  <span className="font-mono">
                    <span className="text-status-ok">+{stats.added}</span>
                    {' / '}
                    <span className="text-status-err">-{stats.removed}</span>
                  </span>
                </div>
              ) : (
                <span className="text-xs text-ink-subtle">
                  {comparisonMeta.summary ? `${comparisonMeta.summary} · No changes` : 'No changes'}
                </span>
              )}

              {viewMode === 'unified' && (
                <button
                  type="button"
                  onClick={() => setChangesOnly((prev) => !prev)}
                  className="h-9 md:h-8 px-3 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  {changesOnly ? 'Full file' : 'Changes only'}
                </button>
              )}

              <div className="w-full sm:w-auto grid grid-cols-3 md:inline-flex items-center p-1 rounded-xl border border-hairline bg-surface-2">
                {(
                  [
                    ['unified', 'Changes'],
                    ['split', 'Split'],
                    ['draft', 'Draft'],
                    [
                      'published',
                      isComparingHistorical ? `v${baselineVersionNumber}` : 'Current',
                    ],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setViewMode(key)}
                    className={`${
                      key === 'split' ? 'hidden lg:inline-flex' : 'inline-flex'
                    } items-center justify-center h-8 md:h-7 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
          )}
        </div>

        {activeTab !== 'versions' ? (
          <>
            {viewMode === 'unified' && (
              <div className="max-h-[68vh] overflow-auto font-mono text-xs leading-6">
                {visibleUnifiedRows.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5 font-sans">
                    <p className="text-xs text-ink-muted">
                      {comparisonMeta.summary
                        ? `No differences in ${activeFile} (${comparisonMeta.summary}).`
                        : 'No changes to show.'}
                    </p>
                    {diffRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setChangesOnly(false)}
                        className="h-8 px-3 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover"
                      >
                        Show full file
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full border-collapse">
                    <tbody>
                      {visibleUnifiedRows.map((row, idx) =>
                        row.type === 'hunk' ? (
                          <tr key={idx} className="bg-surface-2/80 border-y border-hairline">
                            <td
                              colSpan={4}
                              className="px-4 py-1 text-[11px] font-sans text-ink-subtle text-center select-none"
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
              <div className="max-h-[68vh] overflow-y-auto grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
                <div className="overflow-x-auto">
                  <div className="sticky top-0 z-10 px-4 py-2 border-b border-hairline bg-surface-2/90 backdrop-blur-xs text-xs font-medium text-ink-muted">
                    {comparisonMeta.oldLabel}
                  </div>
                  <pre className="p-4 font-mono text-xs leading-6 text-ink-muted whitespace-pre">
                    {compareOldText || '(empty)'}
                  </pre>
                </div>
                <div className="overflow-x-auto">
                  <div className="sticky top-0 z-10 px-4 py-2 border-b border-hairline bg-surface-2/90 backdrop-blur-xs text-xs font-medium text-ink">
                    {comparisonMeta.newLabel}
                  </div>
                  <pre className="p-4 font-mono text-xs leading-6 text-ink whitespace-pre">
                    {compareNewText || '(empty)'}
                  </pre>
                </div>
              </div>
            )}

            {(viewMode === 'draft' || viewMode === 'published') && (
              <div className="max-h-[68vh] overflow-auto font-mono text-xs leading-6">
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
          </>
        ) : versions.length === 0 ? (
          <div className="p-6 text-xs text-ink-muted">No published versions yet.</div>
        ) : (
          <div className="max-h-[68vh] overflow-y-auto divide-y divide-hairline">
            {versions.map((v, idx) => {
              const isLive = v.version === liveVersionNumber;
              const isComparingThis =
                isComparingHistorical && baselineVersionNumber === v.version;
              const canApplyThisVersion =
                admin && Boolean(v.restorable) && (!isLive || hasPendingDraft);
              const previousVersionNumber = versions[idx + 1]?.version ?? null;

              return (
                <div
                  key={v.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-ink tabular-nums">
                        v{v.version}
                      </span>
                      {isLive && (
                        <span className="font-medium text-status-ok">Current</span>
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
                    </div>
                    <div className="text-xs text-ink-subtle flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                      <span>{v.publishedByName ?? v.publishedByLabel ?? 'Deleted account'}</span>
                      <span aria-hidden="true">·</span>
                      <span title={v.createdAt}>{formatRelativeTime(v.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingVersionNum === v.version}
                      onMouseEnter={() => prefetchConfigVersion(v.version)}
                      onFocus={() => prefetchConfigVersion(v.version)}
                      onTouchStart={() => prefetchConfigVersion(v.version)}
                      onClick={() => void handleCompareVersion(v.version)}
                      className={`h-10 sm:h-8 px-3 rounded-xl border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        isComparingThis
                          ? 'border-accent bg-accent text-on-accent font-semibold hover:bg-accent-hover'
                          : 'border-hairline-strong bg-surface text-ink font-medium hover:bg-surface-hover'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {loadingVersionNum === v.version
                          ? 'Loading…'
                          : isComparingThis
                            ? 'Comparing'
                            : isLive
                              ? 'View'
                              : 'Compare'}
                      </span>
                    </button>

                    {previousVersionNumber !== null && (
                      <button
                        type="button"
                        disabled={loadingDiffVersionNum !== null}
                        title={`Show changes from v${previousVersionNumber} to v${v.version}`}
                        onMouseEnter={() => {
                          prefetchConfigVersion(v.version);
                          prefetchConfigVersion(previousVersionNumber);
                        }}
                        onFocus={() => {
                          prefetchConfigVersion(v.version);
                          prefetchConfigVersion(previousVersionNumber);
                        }}
                        onClick={() => void handleOpenVersionDiff(v.version, previousVersionNumber)}
                        className="h-10 sm:h-8 px-3 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {loadingDiffVersionNum === v.version ? 'Loading…' : 'Diff'}
                        </span>
                      </button>
                    )}

                    {admin && (
                      <button
                        type="button"
                        disabled={!canApplyThisVersion || busyAction !== null}
                        title={
                          !v.restorable
                            ? 'This older version cannot be restored'
                            : isLive && !hasPendingDraft
                              ? 'This is already the current version'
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

      {/* Version-to-Previous Diff Modal */}
      {versionDiffModal && versionDiffData && (() => {
        const currMeta = versions.find((m) => m.version === versionDiffModal.currentVersion.version);
        const isCurrLive = versionDiffModal.currentVersion.version === liveVersionNumber;
        const canApplyCurr =
          admin &&
          Boolean(versionDiffModal.currentVersion.restorable) &&
          (!isCurrLive || hasPendingDraft);
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setVersionDiffModal(null)}
              aria-hidden="true"
            />
            <div
              ref={diffDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={`Diff v${versionDiffModal.previousVersion.version} to v${versionDiffModal.currentVersion.version}`}
              className="relative z-10 w-full sm:max-w-3xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-hairline-strong shadow-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink font-mono tabular-nums">
                    v{versionDiffModal.previousVersion.version} → v{versionDiffModal.currentVersion.version}
                  </h2>
                  <p className="text-xs text-ink-subtle truncate">
                    Changes in {versionDiffTab}
                    {(versionDiffData.added > 0 || versionDiffData.removed > 0) && (
                      <span className="ml-2 font-mono tabular-nums">
                        {versionDiffData.added > 0 && (
                          <span className="text-status-ok">+{versionDiffData.added}</span>
                        )}
                        {versionDiffData.added > 0 && versionDiffData.removed > 0 && ' '}
                        {versionDiffData.removed > 0 && (
                          <span className="text-status-err">-{versionDiffData.removed}</span>
                        )}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVersionDiffModal(null)}
                  aria-label="Close diff dialog"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-hairline bg-surface-2/40 flex items-center justify-between gap-2">
                <div className="inline-flex items-center p-1 rounded-xl border border-hairline bg-surface gap-1">
                  {(['firewall', 'ethers'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setVersionDiffTab(tab);
                        setCopiedVersionDiff(false);
                      }}
                      className={`h-7 px-3 rounded-lg text-xs font-medium capitalize transition-colors ${
                        versionDiffTab === tab
                          ? 'bg-accent text-on-accent font-semibold'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyVersionDiff()}
                  className="h-8 px-3 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedVersionDiff ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedVersionDiff ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex-1 overflow-auto font-mono text-xs leading-6">
                {versionDiffData.foldedRows.length === 0 ? (
                  <div className="p-8 text-center text-xs font-sans text-ink-muted">
                    No differences between v{versionDiffModal.previousVersion.version} and v
                    {versionDiffModal.currentVersion.version} for {versionDiffTab}.
                  </div>
                ) : (
                  <table className="w-full border-collapse">
                    <tbody>
                      {versionDiffData.foldedRows.map((row, idx) =>
                        row.type === 'hunk' ? (
                          <tr key={idx} className="bg-surface-2/80 text-ink-subtle">
                            <td colSpan={4} className="px-4 py-1 text-[11px] font-sans">
                              ⋯ {row.text}
                            </td>
                          </tr>
                        ) : (
                          <tr
                            key={idx}
                            className={
                              row.type === 'added'
                                ? 'bg-status-ok/10'
                                : row.type === 'removed'
                                  ? 'bg-status-err/10'
                                  : ''
                            }
                          >
                            <td className="w-10 px-2 text-right select-none text-ink-subtle tabular-nums">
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

              <div className="px-5 py-3.5 border-t border-hairline bg-surface-2/40 flex items-center justify-end gap-2 pb-safe-sheet sm:pb-3.5">
                <button
                  type="button"
                  onClick={() => setVersionDiffModal(null)}
                  className="h-10 sm:h-9 px-4 rounded-xl border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
                >
                  Close
                </button>
                {canApplyCurr && currMeta && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setVersionDiffModal(null);
                      setConfirmApplyMeta(currMeta);
                    }}
                    className="h-10 sm:h-9 px-4 rounded-xl bg-brand text-on-brand text-xs font-semibold hover:bg-brand-hover disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Apply v{currMeta.version}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirm Apply Previous Version Modal */}
      {confirmApplyMeta && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => busyAction !== 'apply' && setConfirmApplyMeta(null)}
            aria-hidden="true"
          />
          <div
            ref={applyDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={`Apply config v${confirmApplyMeta.version}`}
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-surface border border-hairline-strong shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink tabular-nums">
                Apply v{confirmApplyMeta.version}?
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
                This will restore all devices, groups, schedules, and settings back to{' '}
                <span className="font-semibold text-ink">v{confirmApplyMeta.version}</span>, and
                publish it as{' '}
                <span className="font-semibold text-ink">v{liveVersionNumber + 1}</span>.
              </p>

              {hasPendingDraft && (
                <div className="p-3 rounded-xl border border-hairline-strong bg-surface-2 flex items-start gap-2.5 text-status-warn">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    You have {draftState.pendingActionCount} unsaved change
                    {draftState.pendingActionCount === 1 ? '' : 's'}. Applying v
                    {confirmApplyMeta.version} will discard them.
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
