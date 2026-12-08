import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { newLocalId } from '../lib/local-draft';
import { canManageGroup, formatDuplicateResult, isAdmin } from '../lib/rbac';
import type {
  Account,
  BulkImportParsedLine,
  ClientPublishOp,
  Device,
  DuplicateFieldStatus,
  Group,
} from '../lib/types';
import { useDialogA11y } from '../lib/ui-hooks';
import { parseBulkImportLines } from '../lib/validators';
import { ToggleSwitch } from './ToggleSwitch';

interface BulkImportModalProps {
  open: boolean;
  groups: Group[];
  existingDevices?: Device[];
  account: Account;
  defaultGroupId?: string | null;
  onClose: () => void;
  onStageAction: (summary: string, ops: ClientPublishOp[]) => void;
  onImported: (message: string) => void;
}

const SAMPLE_LINES = `AA:BB:CC:DD:EE:01 Living Room TV
AA-BB-CC-DD-EE-02 Office Printer`;

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  open,
  groups,
  existingDevices = [],
  account,
  defaultGroupId = null,
  onClose,
  onStageAction,
  onImported,
}) => {
  const admin = isAdmin(account);
  const manageableGroups = groups.filter((g) => canManageGroup(account, g.id));

  const [text, setText] = useState('');
  const [groupId, setGroupId] = useState<string>('');
  const [enabled, setEnabled] = useState(true);
  const [report, setReport] = useState<BulkImportParsedLine[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, dialogRef, loading);

  useEffect(() => {
    if (!open) return;
    setText('');
    setReport(null);
    setError(null);
    const hasManageableDefault =
      defaultGroupId &&
      defaultGroupId !== 'ALL' &&
      defaultGroupId !== 'UNGROUPED' &&
      manageableGroups.some((g) => g.id === defaultGroupId);
    const initialGroup = hasManageableDefault
      ? defaultGroupId
      : manageableGroups[0]?.id ?? '';
    setGroupId(initialGroup);
    setEnabled(true);
  }, [open, defaultGroupId]);

  if (!open) return null;

  const validCount = report ? report.filter((r) => r.status === 'valid').length : 0;

  const buildDuplicateReport = async (): Promise<BulkImportParsedLine[]> => {
    const parsedRows = parseBulkImportLines(text);
    const macMap = new Map(existingDevices.map((d) => [d.mac, d]));
    const nameMap = new Map(existingDevices.map((d) => [d.name.toLowerCase(), d]));

    let hiddenMacs: Record<string, DuplicateFieldStatus> = {};
    let hiddenNames: Record<string, DuplicateFieldStatus> = {};

    if (!admin) {
      const candidateMacs = parsedRows
        .filter((r) => !r.error && r.mac && !macMap.has(r.mac))
        .map((r) => r.mac!);
      const candidateNames = parsedRows
        .filter((r) => !r.error && r.name && !nameMap.has(r.name.toLowerCase()))
        .map((r) => r.name);
      if (candidateMacs.length > 0 || candidateNames.length > 0) {
        const res = await api.checkDuplicate({
          macs: candidateMacs,
          names: candidateNames,
        });
        hiddenMacs = res.existingMacs ?? {};
        hiddenNames = res.existingNames ?? {};
      }
    }

    return parsedRows.map((row) => {
      if (row.error) {
        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: row.duplicateInBatch ? ('duplicate_in_batch' as const) : ('invalid' as const),
          reason: row.error,
        };
      }

      const localMac = row.mac ? macMap.get(row.mac) : undefined;
      if (localMac) {
        const formatted = formatDuplicateResult(
          account,
          {
            id: localMac.id,
            name: localMac.name,
            groupId: localMac.groupId,
            groupName: localMac.groupName ?? null,
          },
          ''
        );
        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: 'duplicate_in_db' as const,
          reason: `MAC ${formatted.message}`,
        };
      }

      const hiddenMac = row.mac ? hiddenMacs[row.mac] : undefined;
      if (hiddenMac?.hidden) {
        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: 'duplicate_in_db' as const,
          reason: `MAC ${hiddenMac.message}`,
        };
      }

      const localName = nameMap.get(row.name.toLowerCase());
      if (localName) {
        const formatted = formatDuplicateResult(
          account,
          {
            id: localName.id,
            name: localName.name,
            groupId: localName.groupId,
            groupName: localName.groupName ?? null,
          },
          ''
        );
        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: 'duplicate_in_db' as const,
          reason: `Name ${formatted.message}`,
        };
      }

      const hiddenName = hiddenNames[row.name.toLowerCase()];
      if (hiddenName?.hidden) {
        return {
          lineNumber: row.lineNumber,
          raw: row.raw,
          mac: row.mac,
          name: row.name,
          status: 'duplicate_in_db' as const,
          reason: `Name ${hiddenName.message}`,
        };
      }

      return {
        lineNumber: row.lineNumber,
        raw: row.raw,
        mac: row.mac,
        name: row.name,
        status: 'valid' as const,
      };
    });
  };

  const handleValidate = async () => {
    setError(null);
    if (!text.trim()) {
      setError('Enter at least one MAC and name.');
      return;
    }
    setLoading(true);
    try {
      const nextReport = await buildDuplicateReport();
      setReport(nextReport);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Validation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    setError(null);
    setLoading(true);
    try {
      const nextReport = report ?? (await buildDuplicateReport());
      setReport(nextReport);
      const validRows = nextReport.filter((r) => r.status === 'valid' && r.mac);
      if (validRows.length === 0) {
        setError('No valid unique devices to import.');
        return;
      }
      const targetGroupId = groupId || null;
      const ops: ClientPublishOp[] = validRows.map((row) => ({
        kind: 'device.create',
        clientId: newLocalId('local_dev'),
        mac: row.mac!,
        name: row.name,
        enabled,
        groupId: targetGroupId,
      }));
      onStageAction(
        `Bulk imported ${validRows.length} device${validRows.length === 1 ? '' : 's'}`,
        ops
      );
      const skipped = nextReport.length - validRows.length;
      onImported(
        `Staged ${validRows.length} device${validRows.length === 1 ? '' : 's'} locally${
          skipped > 0 ? ` (${skipped} skipped)` : ''
        }`
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => {
          if (!loading) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-import-title"
        className="relative z-10 w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden"
      >
        <div className="w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden" aria-hidden="true" />

        <div className="px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0">
          <h2 id="bulk-import-title" className="text-base font-semibold text-ink">
            Bulk Import
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk import modal"
            className="h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="bulk-group-select" className="block text-xs font-medium text-ink-muted">
                Group
              </label>
              <select
                id="bulk-group-select"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full h-11 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink"
              >
                {admin && <option value="">Ungrouped</option>}
                {manageableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3 px-3.5 py-2.5 sm:py-0 sm:pt-5 rounded-xl bg-surface-2/60 sm:bg-transparent">
              <span className="text-xs font-medium text-ink-muted">Allow internet</span>
              <ToggleSwitch
                checked={enabled}
                onChange={setEnabled}
                label="Allow imported devices"
                size="sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="bulk-textarea" className="text-xs font-medium text-ink-muted">
                MAC &amp; Name (one per line)
              </label>
              <button
                type="button"
                onClick={() => {
                  setText(SAMPLE_LINES);
                  setReport(null);
                }}
                className="text-xs font-medium text-brand hover:underline"
              >
                Sample
              </button>
            </div>
            <textarea
              id="bulk-textarea"
              rows={5}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setReport(null);
              }}
              placeholder="80:30:49:63:BE:27 Living_Room_TV&#10;4C:E0:DB:FE:7F:67 Office_Laptop"
              spellCheck={false}
              className="w-full rounded-xl border border-hairline-strong bg-canvas p-3 font-mono text-xs text-ink placeholder:text-ink-subtle leading-relaxed focus:border-brand"
            />
          </div>

          {loading && (
            <p role="status" className="text-xs text-ink-muted">
              Checking for duplicates…
            </p>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err">
              {error}
            </div>
          )}

          {report && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">Results</span>
                <span className="text-ink-muted tabular-nums">
                  {validCount} ready · {report.length - validCount} skipped
                </span>
              </div>
              <div className="border border-hairline rounded-xl overflow-hidden divide-y divide-hairline">
                {report.map((row) => (
                  <div
                    key={row.lineNumber}
                    className="px-3.5 py-2.5 bg-canvas flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-medium text-ink truncate">
                        {row.name || '—'}
                      </div>
                      <div className="font-mono text-[11px] text-ink-subtle tabular-nums">
                        {row.mac ?? `Line ${row.lineNumber}`}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-medium ${
                        row.status === 'valid' ? 'text-status-ok' : 'text-status-err'
                      }`}
                    >
                      {row.status === 'valid' ? 'Ready' : row.reason}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 pb-safe-sheet sm:pb-3.5 border-t border-hairline grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex h-10 px-4 items-center justify-center rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || !text.trim()}
            onClick={() => void handleValidate()}
            className="h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-surface-2 text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 whitespace-nowrap"
          >
            {loading ? 'Checking…' : 'Check'}
          </button>
          <button
            type="button"
            disabled={loading || !report || validCount === 0}
            onClick={() => void handleCommit()}
            className="h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Import{validCount > 0 ? ` (${validCount})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
};
