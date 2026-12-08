import React, { useEffect, useRef, useState } from 'react';
import { Check, ClipboardPaste, X } from 'lucide-react';
import { api } from '../lib/api-client';
import { newLocalId } from '../lib/local-draft';
import { canManageGroup, formatDuplicateResult, isAdmin } from '../lib/rbac';
import type {
  Account,
  ClientPublishOp,
  Device,
  DuplicateCheckResponse,
  Group,
} from '../lib/types';
import { useDialogA11y } from '../lib/ui-hooks';
import { macToOctets, normalizeMac, parseSmartPaste, sanitizeEthersName } from '../lib/validators';
import { MacSegmentInput, type MacSegmentInputHandle } from './MacSegmentInput';
import { ToggleSwitch } from './ToggleSwitch';

interface DeviceModalProps {
  open: boolean;
  device: Device | null;
  groups: Group[];
  existingDevices?: Device[];
  account: Account;
  defaultGroupId?: string | null;
  onClose: () => void;
  onStageAction: (summary: string, ops: ClientPublishOp[]) => void;
  onSaved: (message: string) => void;
}

export const DeviceModal: React.FC<DeviceModalProps> = ({
  open,
  device,
  groups,
  existingDevices = [],
  account,
  defaultGroupId = null,
  onClose,
  onStageAction,
  onSaved,
}) => {
  const admin = isAdmin(account);
  const manageableGroups = groups.filter((g) => canManageGroup(account, g.id));

  const [octets, setOctets] = useState<string[]>(['', '', '', '', '', '']);
  const [rawName, setRawName] = useState('');
  const [groupId, setGroupId] = useState<string>('');
  const [enabled, setEnabled] = useState(true);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const macInputRef = useRef<MacSegmentInputHandle | null>(null);

  const [dupStatus, setDupStatus] = useState<DuplicateCheckResponse | null>(null);
  const [checkingDup, setCheckingDup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, dialogRef, submitting);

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
    }
    setPasteFeedback(null);
    setDupStatus(null);
    setError(null);

    if (!device) {
      const timer = window.setTimeout(() => {
        macInputRef.current?.focusFirst();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [open, device, defaultGroupId]);

  const combinedMac = octets.every((o) => /^[0-9A-Fa-f]{2}$/.test(o))
    ? normalizeMac(octets.join(':'))
    : null;
  const sanitizedName = sanitizeEthersName(rawName);

  useEffect(() => {
    if (!open) return;
    if (!combinedMac && !sanitizedName) {
      setDupStatus(null);
      setCheckingDup(false);
      return;
    }

    const localDevices = existingDevices;

    const macMatch = combinedMac
      ? localDevices.find((d) => d.mac === combinedMac && d.id !== device?.id) ?? null
      : null;
    const nameMatch = sanitizedName
      ? localDevices.find(
          (d) =>
            d.name.toLowerCase() === sanitizedName.toLowerCase() &&
            d.id !== device?.id
        ) ?? null
      : null;

    const localMacResult = formatDuplicateResult(
      account,
      macMatch
        ? {
            id: macMatch.id,
            name: macMatch.name,
            groupId: macMatch.groupId,
            groupName: macMatch.groupName ?? null,
          }
        : null,
      'MAC available'
    );
    const localNameResult = formatDuplicateResult(
      account,
      nameMatch
        ? {
            id: nameMatch.id,
            name: nameMatch.name,
            groupId: nameMatch.groupId,
            groupName: nameMatch.groupName ?? null,
          }
        : null,
      'Name available'
    );

    // ADMIN sees all devices locally; MEMBER trusts local matches and checks server only for hidden-group collisions
    const macResolvedLocally = admin || !combinedMac || localMacResult.exists;
    const nameResolvedLocally = admin || !sanitizedName || localNameResult.exists;

    if (macResolvedLocally && nameResolvedLocally) {
      setDupStatus({ mac: localMacResult, name: localNameResult });
      setCheckingDup(false);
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
          setDupStatus({
            mac: res.mac.hidden ? res.mac : localMacResult,
            name: res.name.hidden ? res.name : localNameResult,
          });
        }
      } catch {
        if (!cancelled) {
          setDupStatus({ mac: localMacResult, name: localNameResult });
        }
      } finally {
        if (!cancelled) setCheckingDup(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, combinedMac, sanitizedName, device?.id, existingDevices, account, admin]);

  useEffect(() => {
    if (!open) return;
    const handleWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const text = e.clipboardData?.getData('text');
      if (!text) return;
      const parsed = parseSmartPaste(text);
      if (!parsed.mac) return;
      e.preventDefault();
      setOctets(parsed.octets);
      if (parsed.name) {
        setRawName(parsed.name);
        setPasteFeedback(`Filled ${parsed.name}`);
      } else {
        setPasteFeedback(`Filled ${parsed.mac}`);
      }
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [open]);

  if (!open) return null;

  const applyPasteText = (text: string) => {
    const parsed = parseSmartPaste(text);
    if (!parsed.mac) {
      setPasteFeedback('No valid MAC found in clipboard');
      return;
    }
    setOctets(parsed.octets);
    if (parsed.name) {
      setRawName(parsed.name);
      setPasteFeedback(`Filled ${parsed.name}`);
    } else {
      setPasteFeedback(`Filled ${parsed.mac}`);
    }
  };

  const handlePasteButton = async () => {
    setPasteFeedback(null);
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isApple =
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad/i.test(navigator.platform || ua);
    const isSafari =
      /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);
    const isInIframe =
      typeof window !== 'undefined' && window.self !== window.top;

    // Safari inside an iframe displays a native "Paste" callout and resolves readText() to ""
    if (!(isSafari && isInIframe) && navigator.clipboard && navigator.clipboard.readText) {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          applyPasteText(clip);
          return;
        }
      } catch {
        // Clipboard read permission denied or blocked by browser/iframe policy
      }
    }

    macInputRef.current?.focusFirst();
    const isTouchDevice = /iPhone|iPad|iPod|Android/i.test(ua);
    setPasteFeedback(
      isTouchDevice
        ? 'Tap box & choose Paste'
        : `Press ${isApple ? '⌘V' : 'Ctrl+V'} to paste`
    );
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!combinedMac) {
      setError('Enter a valid MAC address.');
      return;
    }
    if (!sanitizedName) {
      setError('Enter a device name.');
      return;
    }

    setSubmitting(true);
    try {
      const targetGroupId = groupId || null;
      if (device) {
        onStageAction(`Updated device ${sanitizedName}`, [
          {
            kind: 'device.update',
            id: device.id,
            patch: {
              mac: combinedMac,
              name: sanitizedName,
              groupId: targetGroupId,
              enabled,
            },
          },
        ]);
        onSaved(`Updated ${sanitizedName} locally`);
      } else {
        onStageAction(`Added device ${sanitizedName} (${combinedMac})`, [
          {
            kind: 'device.create',
            clientId: newLocalId('local_dev'),
            mac: combinedMac,
            name: sanitizedName,
            groupId: targetGroupId,
            enabled,
          },
        ]);
        onSaved(`Added ${sanitizedName} locally`);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-modal-title"
        className="relative z-10 w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden"
      >
        <div className="w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden" aria-hidden="true" />

        <div className="px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0">
          <h2 id="device-modal-title" className="text-base font-semibold text-ink">
            {device ? 'Edit Device' : 'Add Device'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 pb-safe-sheet sm:pb-5 space-y-5 overflow-y-auto">
          {/* MAC Address */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-ink-muted">MAC Address</label>
              <button
                type="button"
                onClick={() => void handlePasteButton()}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:bg-brand-soft rounded-lg transition-colors whitespace-nowrap"
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Paste</span>
              </button>
            </div>

            <MacSegmentInput
              ref={macInputRef}
              octets={octets}
              onChange={setOctets}
              onSmartPaste={(parsed) => {
                if (parsed.name) {
                  setRawName(parsed.name);
                  setPasteFeedback(`Filled ${parsed.name}`);
                } else if (parsed.mac) {
                  setPasteFeedback(`Filled ${parsed.mac}`);
                }
              }}
            />

            {(combinedMac || pasteFeedback) && (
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
                    <span className="text-ink-subtle">Checking…</span>
                  )
                ) : (
                  <span />
                )}
                {pasteFeedback && <span className="text-ink-muted truncate">{pasteFeedback}</span>}
              </div>
            )}
          </div>

          {/* Device Name */}
          <div className="space-y-1.5">
            <label htmlFor="device-name-input" className="block text-xs font-medium text-ink-muted">
              Name
            </label>
            <input
              id="device-name-input"
              type="text"
              value={rawName}
              onChange={(e) => setRawName(e.target.value)}
              placeholder="Living Room TV"
              autoComplete="off"
              className="w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand transition-colors"
            />
            {(rawName.trim() || sanitizedName) && (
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
                    <span className="text-ink-subtle">Checking…</span>
                  )
                ) : (
                  <span className="text-status-err">
                    Name must include at least one letter or number
                  </span>
                )}
                {rawName.trim() && sanitizedName && rawName.trim() !== sanitizedName && (
                  <span className="font-mono text-ink-subtle">{sanitizedName}</span>
                )}
              </div>
            )}
          </div>

          {/* Group */}
          <div className="space-y-1.5">
            <label htmlFor="device-group-select" className="block text-xs font-medium text-ink-muted">
              Group
            </label>
            <select
              id="device-group-select"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink focus:border-brand transition-colors"
            >
              {admin && <option value="">Ungrouped</option>}
              {manageableGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Internet Access Toggle */}
          <div className="flex items-center justify-between gap-4 py-3.5 px-4 rounded-2xl bg-surface-2/70">
            <div>
              <div className="text-sm font-medium text-ink">Internet Access</div>
              <div className="text-xs text-ink-subtle mt-0.5">
                {enabled ? 'Allowed' : 'Blocked'}
              </div>
            </div>
            <ToggleSwitch
              checked={enabled}
              onChange={setEnabled}
              label="Allow internet access for device"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {submitting ? 'Saving…' : device ? 'Save' : 'Add Device'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
