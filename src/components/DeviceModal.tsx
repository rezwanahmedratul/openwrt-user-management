import React, { useEffect, useState } from 'react';
import { Check, ClipboardPaste, X } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import { canManageGroup, isAdmin } from '../lib/rbac';
import type { Account, Device, DuplicateCheckResponse, Group } from '../lib/types';
import { macToOctets, normalizeMac, parseSmartPaste, sanitizeEthersName } from '../lib/validators';
import { MacSegmentInput } from './MacSegmentInput';
import { ToggleSwitch } from './ToggleSwitch';

interface DeviceModalProps {
  open: boolean;
  device: Device | null;
  groups: Group[];
  account: Account;
  defaultGroupId?: string | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export const DeviceModal: React.FC<DeviceModalProps> = ({
  open,
  device,
  groups,
  account,
  defaultGroupId = null,
  onClose,
  onSaved,
}) => {
  const admin = isAdmin(account);
  const manageableGroups = groups.filter((g) => canManageGroup(account, g.id));

  const [octets, setOctets] = useState<string[]>(['', '', '', '', '', '']);
  const [rawName, setRawName] = useState('');
  const [groupId, setGroupId] = useState<string>('');
  const [enabled, setEnabled] = useState(true);
  const [pasteDrawerOpen, setPasteDrawerOpen] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const [dupStatus, setDupStatus] = useState<DuplicateCheckResponse | null>(null);
  const [checkingDup, setCheckingDup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (device) {
      setOctets(macToOctets(device.mac));
      setRawName(device.name);
      setGroupId(device.groupId ?? '');
      setEnabled(device.enabled);
    } else {
      setOctets(['', '', '', '', '', '']);
      setRawName('');
      const initialGroup =
        defaultGroupId && defaultGroupId !== 'ALL' && defaultGroupId !== 'UNGROUPED'
          ? defaultGroupId
          : admin
            ? manageableGroups[0]?.id ?? ''
            : manageableGroups[0]?.id ?? '';
      setGroupId(initialGroup);
      setEnabled(true);
    }
    setPasteDrawerOpen(false);
    setPasteInput('');
    setPasteFeedback(null);
    setDupStatus(null);
    setError(null);
  }, [open, device, defaultGroupId]);

  const combinedMac = octets.every((o) => /^[0-9A-Fa-f]{2}$/.test(o))
    ? normalizeMac(octets.join(':'))
    : null;
  const sanitizedName = sanitizeEthersName(rawName);

  // Debounced live duplicate check
  useEffect(() => {
    if (!open) return;
    if (!combinedMac && !sanitizedName) {
      setDupStatus(null);
      return;
    }

    let cancelled = false;
    setCheckingDup(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.checkDuplicate({
          mac: combinedMac ?? undefined,
          name: sanitizedName || undefined,
          excludeId: device?.id,
        });
        if (!cancelled) {
          setDupStatus(res);
        }
      } catch {
        // Ignore transient check errors; server validates on submit
      } finally {
        if (!cancelled) setCheckingDup(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, combinedMac, sanitizedName, device?.id]);

  if (!open) return null;

  const applyPasteText = (text: string) => {
    const parsed = parseSmartPaste(text);
    if (!parsed.mac) {
      setPasteFeedback('Could not find a valid MAC address in the pasted text.');
      return;
    }
    setOctets(parsed.octets);
    if (parsed.name) {
      setRawName(parsed.name);
      setPasteFeedback(`Filled ${parsed.mac} and ${parsed.name}`);
    } else {
      setPasteFeedback(`Filled ${parsed.mac}`);
    }
    setPasteInput('');
    setPasteDrawerOpen(false);
  };

  const handlePasteButton = async () => {
    setPasteFeedback(null);
    if (navigator.clipboard && navigator.clipboard.readText) {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          applyPasteText(clip);
          return;
        }
      } catch {
        // Fall through to inline paste input
      }
    }
    setPasteDrawerOpen((prev) => !prev);
  };

  const macDuplicate = Boolean(combinedMac && dupStatus?.mac.exists);
  const nameDuplicate = Boolean(sanitizedName && dupStatus?.name.exists);
  const canSubmit =
    Boolean(combinedMac) &&
    Boolean(sanitizedName) &&
    !macDuplicate &&
    !nameDuplicate &&
    !checkingDup &&
    !submitting &&
    (admin || groupId !== '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!combinedMac) {
      setError('Complete all 6 hexadecimal MAC address boxes.');
      return;
    }
    if (!sanitizedName) {
      setError('Enter a valid device name.');
      return;
    }

    setSubmitting(true);
    try {
      if (device) {
        await api.updateDevice(device.id, {
          mac: combinedMac,
          name: sanitizedName,
          groupId: groupId || null,
          enabled,
        });
        await onSaved(`Updated ${sanitizedName}`);
      } else {
        await api.createDevice({
          mac: combinedMac,
          name: sanitizedName,
          groupId: groupId || null,
          enabled,
        });
        await onSaved(`Added ${sanitizedName} to draft`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save device');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/65" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-modal-title"
        className="relative z-10 w-full max-w-lg rounded-lg border border-hairline-strong bg-surface overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-4">
          <h2 id="device-modal-title" className="text-base font-semibold text-ink">
            {device ? 'Edit Device' : 'Add Device'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* MAC Input + Smart Paste */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-ink">MAC Address</label>
              <button
                type="button"
                onClick={() => void handlePasteButton()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink px-2 py-1 rounded-md border border-hairline bg-canvas hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Smart Paste</span>
              </button>
            </div>

            {pasteDrawerOpen && (
              <div className="p-3 rounded-md border border-hairline bg-surface-2 space-y-2">
                <label htmlFor="smart-paste-line" className="block text-xs text-ink-muted">
                  Paste an ethers line (<code className="font-mono">AA:BB:CC:DD:EE:FF Name</code>) or standalone MAC:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="smart-paste-line"
                    type="text"
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    placeholder="80:30:49:63:BE:27 Living Room TV"
                    className="flex-1 h-9 rounded-md border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink placeholder:text-ink-subtle"
                  />
                  <button
                    type="button"
                    onClick={() => applyPasteText(pasteInput)}
                    className="h-9 px-3 rounded-md bg-accent text-on-accent text-xs font-medium hover:bg-accent-hover whitespace-nowrap shrink-0"
                  >
                    Parse
                  </button>
                </div>
              </div>
            )}

            <MacSegmentInput
              octets={octets}
              onChange={setOctets}
              onSmartPasteName={(parsedName) => {
                if (!rawName.trim()) setRawName(parsedName);
                setPasteFeedback(`Smart-pasted MAC and name "${parsedName}"`);
              }}
            />

            <div className="min-h-4 flex items-center justify-between gap-2 text-xs">
              {combinedMac ? (
                dupStatus?.mac ? (
                  <span
                    data-testid="mac-duplicate-status"
                    className={
                      dupStatus.mac.exists
                        ? 'text-status-err font-medium'
                        : 'text-status-ok inline-flex items-center gap-1'
                    }
                  >
                    {!dupStatus.mac.exists && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    {dupStatus.mac.message}
                  </span>
                ) : (
                  <span className="text-ink-subtle">Checking MAC availability…</span>
                )
              ) : (
                <span className="text-ink-subtle">
                  Enter 6 two-character hex pairs or paste directly into any box.
                </span>
              )}
              {pasteFeedback && <span className="text-ink-muted truncate">{pasteFeedback}</span>}
            </div>
          </div>

          {/* Device Name */}
          <div className="space-y-2">
            <label htmlFor="device-name-input" className="block text-xs font-medium text-ink">
              Device Name (<span className="font-mono">/etc/ethers</span>)
            </label>
            <input
              id="device-name-input"
              type="text"
              value={rawName}
              onChange={(e) => setRawName(e.target.value)}
              placeholder="e.g. Living Room TV"
              autoComplete="off"
              className="w-full h-10 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-ink transition-colors"
            />
            <div className="min-h-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              {sanitizedName ? (
                dupStatus?.name ? (
                  <span
                    data-testid="name-duplicate-status"
                    className={
                      dupStatus.name.exists
                        ? 'text-status-err font-medium'
                        : 'text-status-ok inline-flex items-center gap-1'
                    }
                  >
                    {!dupStatus.name.exists && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    {dupStatus.name.message}
                  </span>
                ) : (
                  <span className="text-ink-subtle">Checking name availability…</span>
                )
              ) : (
                <span className="text-ink-subtle">Spaces convert to underscores automatically.</span>
              )}
              {rawName.trim() && sanitizedName && rawName.trim() !== sanitizedName && (
                <span className="font-mono text-ink-muted">
                  Saved as: {sanitizedName}
                </span>
              )}
            </div>
          </div>

          {/* Group Assignment */}
          <div className="space-y-2">
            <label htmlFor="device-group-select" className="block text-xs font-medium text-ink">
              Group
            </label>
            <select
              id="device-group-select"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full h-10 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink focus:border-ink transition-colors"
            >
              {admin && <option value="">Ungrouped (ADMIN only)</option>}
              {manageableGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Internet Access Toggle */}
          <div className="flex items-center justify-between gap-4 py-3 border-t border-b border-hairline">
            <div>
              <div className="text-sm font-medium text-ink">Internet Access</div>
              <div className="text-xs text-ink-muted">
                {enabled
                  ? 'Allowed — included in generated firewall ACCEPT rule'
                  : 'Blocked — omitted from firewall rules while retained in ethers'}
              </div>
            </div>
            <ToggleSwitch
              checked={enabled}
              onChange={setEnabled}
              label="Allow internet access for device"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-status-err/40 bg-surface-2 px-3 py-2 text-xs text-status-err">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="h-9 px-4 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {submitting ? 'Saving…' : device ? 'Save Changes' : 'Add Device'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
