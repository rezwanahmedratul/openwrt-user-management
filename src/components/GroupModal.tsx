import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { api, ApiError } from '../lib/api-client';
import type { Group, Weekday } from '../lib/types';
import { ALL_WEEKDAYS } from '../lib/validators';
import { ToggleSwitch } from './ToggleSwitch';

interface GroupModalProps {
  open: boolean;
  group: Group | null;
  canDelete: boolean;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export const GroupModal: React.FC<GroupModalProps> = ({
  open,
  group,
  canDelete,
  onClose,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Group name is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        enabled,
        startDate: startDate.trim() || null,
        stopDate: stopDate.trim() || null,
        startTime: startTime.trim() || null,
        stopTime: stopTime.trim() || null,
        weekdays,
      };
      if (group) {
        await api.updateGroup(group.id, payload);
        await onSaved(`Updated group "${payload.name}"`);
      } else {
        await api.createGroup(payload);
        await onSaved(`Created group "${payload.name}"`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save group');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!group) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.deleteGroup(group.id);
      await onSaved(`Deleted group "${group.name}" (devices moved to Ungrouped)`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete group');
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
        aria-labelledby="group-modal-title"
        className="relative z-10 w-full max-w-lg max-h-[90vh] flex flex-col rounded-lg border border-hairline-strong bg-surface overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-4">
          <h2 id="group-modal-title" className="text-base font-semibold text-ink">
            {group ? `Edit Group · ${group.name}` : 'Create Group'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="group-name-input" className="block text-xs font-medium text-ink">
                Group Name
              </label>
              <input
                id="group-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Kids Tablets"
                className="w-full h-10 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="group-desc-input" className="block text-xs font-medium text-ink">
                Description
              </label>
              <input
                id="group-desc-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note about devices in this group"
                className="w-full h-10 rounded-md border border-hairline-strong bg-canvas px-3 text-sm text-ink placeholder:text-ink-subtle"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-hairline">
            <div>
              <div className="text-sm font-medium text-ink">Group Active</div>
              <div className="text-xs text-ink-muted">
                Disabled groups are completely omitted from generated firewall rules.
              </div>
            </div>
            <ToggleSwitch checked={enabled} onChange={setEnabled} label="Enable group" />
          </div>

          {/* OpenWrt Schedule */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-ink">OpenWrt Access Schedule</h3>
                <p className="text-xs text-ink-subtle">
                  Optional. Emits <code className="font-mono">option utc_time &apos;0&apos;</code> for router local time.
                </p>
              </div>
              <button
                type="button"
                onClick={clearSchedule}
                className="text-xs text-ink-muted hover:text-ink underline underline-offset-4 whitespace-nowrap"
              >
                Clear
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="grp-start-time" className="block text-xs text-ink-muted">
                  Start Time
                </label>
                <input
                  id="grp-start-time"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-2.5 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-stop-time" className="block text-xs text-ink-muted">
                  Stop Time
                </label>
                <input
                  id="grp-stop-time"
                  type="time"
                  value={stopTime}
                  onChange={(e) => setStopTime(e.target.value)}
                  className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-2.5 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-start-date" className="block text-xs text-ink-muted">
                  Start Date
                </label>
                <input
                  id="grp-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-2.5 font-mono text-xs text-ink tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="grp-stop-date" className="block text-xs text-ink-muted">
                  Stop Date
                </label>
                <input
                  id="grp-stop-date"
                  type="date"
                  value={stopDate}
                  onChange={(e) => setStopDate(e.target.value)}
                  className="w-full h-9 rounded-md border border-hairline-strong bg-canvas px-2.5 font-mono text-xs text-ink tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-muted">Weekdays</span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setWeekdays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])}
                    className="text-ink-muted hover:text-ink underline underline-offset-4"
                  >
                    Mon–Fri
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekdays([...ALL_WEEKDAYS])}
                    className="text-ink-muted hover:text-ink underline underline-offset-4"
                  >
                    All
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
                      className={`h-9 rounded-md border text-xs font-medium transition-colors ${
                        selected
                          ? 'border-accent bg-accent text-on-accent'
                          : 'border-hairline bg-canvas text-ink-muted hover:text-ink hover:bg-surface-hover'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-md border border-status-err/40 bg-surface-2 px-3 py-2 text-xs text-status-err">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
            <div>
              {group && canDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDelete()}
                      className="h-9 px-3 rounded-md border border-status-err text-status-err text-xs font-medium hover:bg-surface-hover whitespace-nowrap"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="text-xs text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-9 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-ink-muted hover:text-status-err hover:bg-surface-hover transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-md border border-hairline bg-canvas text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 rounded-md bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 whitespace-nowrap"
              >
                {submitting ? 'Saving…' : group ? 'Save Group' : 'Create Group'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
