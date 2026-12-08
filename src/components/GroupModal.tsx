import React, { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { newLocalId } from '../lib/local-draft';
import type { ClientPublishOp, Group, Weekday } from '../lib/types';
import { useDialogA11y } from '../lib/ui-hooks';
import { ALL_WEEKDAYS, validateGroupSchedule } from '../lib/validators';
import { ToggleSwitch } from './ToggleSwitch';

interface GroupModalProps {
  open: boolean;
  group: Group | null;
  existingGroups?: Group[];
  canDelete: boolean;
  onClose: () => void;
  onStageAction: (summary: string, ops: ClientPublishOp[]) => void;
  onSaved: (message: string) => void;
}

export const GroupModal: React.FC<GroupModalProps> = ({
  open,
  group,
  existingGroups = [],
  canDelete,
  onClose,
  onStageAction,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [stopDate, setStopDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [stopTime, setStopTime] = useState('');
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(open, onClose, dialogRef, submitting);

  useEffect(() => {
    if (!open) return;
    if (group) {
      setName(group.name);
      setDescription(group.description);
      setEnabled(group.enabled);
      setStartDate(group.startDate ?? '');
      setStopDate(group.stopDate ?? '');
      setStartTime(group.startTime ?? '');
      setStopTime(group.stopTime ?? '');
      setWeekdays(group.weekdays);
    } else {
      setName('');
      setDescription('');
      setEnabled(true);
      setStartDate('');
      setStopDate('');
      setStartTime('');
      setStopTime('');
      setWeekdays([]);
    }
    setConfirmDelete(false);
    setError(null);
  }, [open, group]);

  if (!open) return null;

  const toggleDay = (day: Weekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const clearSchedule = () => {
    setStartDate('');
    setStopDate('');
    setStartTime('');
    setStopTime('');
    setWeekdays([]);
  };

  const hasSchedule = Boolean(
    startDate || stopDate || startTime || stopTime || weekdays.length > 0
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Group name is required.');
      return;
    }
    const dup = existingGroups.find(
      (g) => g.id !== group?.id && g.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (dup) {
      setError(`Group "${trimmedName}" already exists.`);
      return;
    }
    const scheduleCheck = validateGroupSchedule({
      startDate: startDate.trim() || null,
      stopDate: stopDate.trim() || null,
      startTime: startTime.trim() || null,
      stopTime: stopTime.trim() || null,
      weekdays,
    });
    if (!scheduleCheck.valid) {
      setError(scheduleCheck.error ?? 'Invalid schedule.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        description: description.trim(),
        enabled,
        startDate: startDate.trim() || null,
        stopDate: stopDate.trim() || null,
        startTime: startTime.trim() || null,
        stopTime: stopTime.trim() || null,
        weekdays,
      };
      if (group) {
        onStageAction(`Updated group ${payload.name}`, [
          { kind: 'group.update', id: group.id, patch: payload },
        ]);
        onSaved(`Updated ${payload.name} locally`);
      } else {
        onStageAction(`Created group ${payload.name}`, [
          {
            kind: 'group.create',
            clientId: newLocalId('local_grp'),
            ...payload,
          },
        ]);
        onSaved(`Created ${payload.name} locally`);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (!group) return;
    setSubmitting(true);
    setError(null);
    try {
      onStageAction(`Deleted group ${group.name}`, [{ kind: 'group.delete', id: group.id }]);
      onSaved(`Deleted ${group.name} locally`);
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
        aria-labelledby="group-modal-title"
        className="relative z-10 w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl float-surface overflow-hidden"
      >
        <div className="w-10 h-1 rounded-full bg-hairline-strong mx-auto mt-2.5 sm:hidden" aria-hidden="true" />

        <div className="px-5 py-3.5 sm:py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0">
          <h2 id="group-modal-title" className="text-base font-semibold text-ink truncate">
            {group ? group.name : 'New Group'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group modal"
            className="h-10 w-10 sm:h-8 sm:w-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 pb-safe-sheet sm:pb-5 space-y-5 overflow-y-auto">
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="group-name-input" className="block text-xs font-medium text-ink-muted">
                Name
              </label>
              <input
                id="group-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kids Tablets"
                className="w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="group-desc-input" className="block text-xs font-medium text-ink-muted">
                Note
              </label>
              <input
                id="group-desc-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional"
                className="w-full h-12 sm:h-10 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none! focus-visible:outline-none! transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5 px-4 rounded-2xl bg-surface-2/70">
            <div>
              <div className="text-sm font-medium text-ink">Group Access</div>
              <div className="text-xs text-ink-subtle mt-0.5">
                {enabled ? 'Active' : 'Paused'}
              </div>
            </div>
            <ToggleSwitch checked={enabled} onChange={setEnabled} label="Enable group" />
          </div>

          {/* Schedule */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">Schedule</h3>
              {hasSchedule && (
                <button
                  type="button"
                  onClick={clearSchedule}
                  className="text-xs font-medium text-brand hover:underline whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="grp-start-time" className="block text-xs text-ink-subtle">
                  Start time
                </label>
                <input
                  id="grp-start-time"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-stop-time" className="block text-xs text-ink-subtle">
                  Stop time
                </label>
                <input
                  id="grp-stop-time"
                  type="time"
                  value={stopTime}
                  onChange={(e) => setStopTime(e.target.value)}
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-start-date" className="block text-xs text-ink-subtle">
                  Start date
                </label>
                <input
                  id="grp-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-stop-date" className="block text-xs text-ink-subtle">
                  Stop date
                </label>
                <input
                  id="grp-stop-date"
                  type="date"
                  value={stopDate}
                  onChange={(e) => setStopDate(e.target.value)}
                  className="w-full h-11 sm:h-9 rounded-xl border border-hairline-strong bg-canvas px-3 font-mono text-xs text-ink tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-subtle">Days</span>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setWeekdays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])}
                    className="text-ink-muted hover:text-ink font-medium"
                  >
                    Weekdays
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekdays([...ALL_WEEKDAYS])}
                    className="text-ink-muted hover:text-ink font-medium"
                  >
                    Every day
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {ALL_WEEKDAYS.map((day) => {
                  const selected = weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleDay(day)}
                      className={`h-11 sm:h-9 rounded-xl border text-xs font-medium transition-colors ${
                        selected
                          ? 'border-brand bg-brand text-on-brand'
                          : 'border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {day.slice(0, 2)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-status-err/30 bg-status-err/5 px-3.5 py-2.5 text-xs text-status-err">
              {error}
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-hairline">
            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5">
              <div className="hidden sm:block">
                {group && canDelete && (
                  confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleDelete()}
                        className="h-10 px-3 rounded-xl border border-status-err text-status-err text-xs font-semibold hover:bg-status-err/10 whitespace-nowrap"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-xs text-ink-muted hover:text-ink px-2"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="h-10 px-3 inline-flex items-center gap-1.5 rounded-xl text-xs font-medium text-ink-muted hover:text-status-err hover:bg-surface-hover transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )
                )}
              </div>

              <div className="col-span-2 grid grid-cols-2 sm:flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-12 sm:h-10 px-4 rounded-xl border border-hairline-strong bg-canvas text-sm sm:text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-12 sm:h-10 px-5 rounded-xl bg-brand text-on-brand text-sm sm:text-xs font-semibold hover:bg-brand-hover disabled:opacity-35 whitespace-nowrap"
                >
                  {submitting ? 'Saving…' : group ? 'Save' : 'Create'}
                </button>
              </div>
            </div>

            {/* Mobile Delete Row */}
            {group && canDelete && (
              <div className="sm:hidden pt-1">
                {confirmDelete ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-11 rounded-xl border border-hairline text-xs font-medium text-ink-muted"
                    >
                      Keep Group
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDelete()}
                      className="h-11 rounded-xl bg-status-err text-white text-xs font-semibold"
                    >
                      Confirm Delete
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full h-11 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-status-err hover:bg-status-err/10"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Delete Group</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
