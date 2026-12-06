import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, BulkImportParsedLine, Group } from '../lib/types';
import { ToggleSwitch } from './ToggleSwitch';

interface BulkImportModalProps {
  open: boolean;
  groups: Group[];
  account: Account;
  defaultGroupId?: string | null;
  onClose: () => void;
  onImported: (message: string) => Promise<void>;
}

const SAMPLE_LINES = `# Paste <MAC> <Name> pairs (one per line)
AA:BB:CC:DD:EE:01 Living Room TV
AA-BB-CC-DD-EE-02 Office Printer
E4:C7:67:52:6A:7F Existing Duplicate Check
invalid-mac-line Broken Entry`;

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  open,
  groups,
  account,
  defaultGroupId = null,
  onClose,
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

  useEffect(() => {
    if (!open) return;
    setText('');
    setReport(null);
    setError(null);
    const initialGroup =
      defaultGroupId && defaultGroupId !== 'ALL' && defaultGroupId !== 'UNGROUPED'
        ? defaultGroupId
        : manageableGroups[0]?.id ?? '';
    setGroupId(initialGroup);
    setEnabled(true);
  }, [open, defaultGroupId]);

  if (!open) return null;

  const validCount = report ? report.filter((r) => r.status === 'valid').length : 0;

  const handleValidate = async () => {
    setError(null);
    if (!text.trim()) {
      setError('Paste at least one "<MAC> <Name>" line to validate.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.bulkImportDevices({
        text,
        groupId: groupId || null,
        enabled,
        dryRun: true,
      });
      setReport(res.report);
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
      const res = await api.bulkImportDevices({
        text,
        groupId: groupId || null,
        enabled,
        dryRun: false,
      });
      setReport(res.report);
      if (res.importedCount > 0) {
        await onImported(
          `Imported ${res.importedCount} device${res.importedCount === 1 ? '' : 's'}${
            res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''
          }`
        );
        onClose();
      } else {
        setError('No valid unique devices to import.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/65" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-import-title"
        className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-lg border border-hairline-strong bg-surface overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="bulk-import-title" className="text-base font-semibold text-ink">
              Bulk Import Devices
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Paste <code className="font-mono">/etc/ethers</code> lines to validate duplicates and import into a group.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk import modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="bulk-group-select" className="block text-xs font-medium text-ink">
                Target Group
              </label>
              <select
                id="bulk-group-select"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink"
              >
                {admin && <option value="">Ungrouped (ADMIN only)</option>}
                {manageableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-5">
              <span className="text-xs text-ink-muted">Allow imported devices</span>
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
              <label htmlFor="bulk-textarea" className="text-xs font-medium text-ink">
                Lines (<span className="font-mono">&lt;MAC&gt; &lt;Name&gt;</span>)
              </label>
              <button
                type="button"
                onClick={() => {
                  setText(SAMPLE_LINES);
                  setReport(null);
                }}
                className="text-xs text-ink-muted hover:text-ink underline underline-offset-4"
              >
                Insert sample
              </button>
            </div>
            <textarea
              id="bulk-textarea"
              rows={6}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setReport(null);
              }}
              placeholder="80:30:49:63:BE:27 Abir_Pc&#10;4C:E0:DB:FE:7F:67 Alamin_Cacchu"
              spellCheck={false}
              className="w-full rounded-md border border-hairline-strong bg-canvas p-3 font-mono text-xs text-ink placeholder:text-ink-subtle leading-relaxed"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-status-err/40 bg-surface-2 px-3 py-2 text-xs text-status-err">
              {error}
            </div>
          )}

          {report && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink">Validation Report</span>
                <span className="text-ink-muted tabular-nums">
                  {validCount} ready · {report.length - validCount} skipped
                </span>
              </div>
              <div className="border border-hairline rounded-md overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-2 text-ink-muted">
                      <th className="py-2 px-3 font-medium">Line</th>
                      <th className="py-2 px-3 font-medium">MAC</th>
                      <th className="py-2 px-3 font-medium">Name</th>
                      <th className="py-2 px-3 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {report.map((row) => (
                      <tr key={row.lineNumber} className="bg-surface">
                        <td className="py-2 px-3 font-mono text-ink-subtle tabular-nums">
                          {row.lineNumber}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink tabular-nums whitespace-nowrap">
                          {row.mac ?? '—'}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink">
                          {row.name || '—'}
                        </td>
                        <td className="py-2 px-3">
                          {row.status === 'valid' ? (
                            <span className="text-status-ok font-medium">Ready to import</span>
                          ) : (
                            <span className="text-status-err">{row.reason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || !text.trim()}
            onClick={() => void handleValidate()}
            className="h-9 px-4 rounded-md border border-hairline-strong bg-surface-2 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-35 whitespace-nowrap"
          >
            {loading ? 'Checking…' : 'Validate Lines'}
          </button>
          <button
            type="button"
            disabled={loading || !report || validCount === 0}
            onClick={() => void handleCommit()}
            className="h-9 px-4 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
          >
            Import {validCount > 0 ? `${validCount} Valid` : ''}
          </button>
        </div>
      </div>
    </div>
  );
};
