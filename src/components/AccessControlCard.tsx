import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { ToggleSwitch } from './ToggleSwitch';
import { formatDateTime12h } from '../lib/format';
import {
  canTurnOffAllowAll,
  getAllowAllDropdownMaxDays,
  getAllowAllMaxDays,
  isAdmin,
} from '../lib/rbac';
import type { Account, AllowAllDurationSpec, ClientPublishOp } from '../lib/types';

interface AccessControlCardProps {
  currentAccount: Account;
  allowAllMode: boolean;
  allowAllUntil: string | null;
  allowAllSetByRole: Account['role'] | null;
  pendingDuration: AllowAllDurationSpec | null;
  onStageAction: (summary: string, ops: ClientPublishOp[]) => void;
  onRequestToggleIndefinite?: (nextEnabled: boolean) => void;
  onNotify: (message: string, kind?: 'info' | 'error') => void;
}

const WEEKDAY_HEADERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function to24Hour(hour12: number, meridiem: 'AM' | 'PM'): number {
  if (meridiem === 'AM') return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

function from24Hour(hour24: number): { hour12: number; meridiem: 'AM' | 'PM' } {
  if (hour24 === 0) return { hour12: 12, meridiem: 'AM' };
  if (hour24 < 12) return { hour12: hour24, meridiem: 'AM' };
  if (hour24 === 12) return { hour12: 12, meridiem: 'PM' };
  return { hour12: hour24 - 12, meridiem: 'PM' };
}

function formatRoleWord(role: Account['role'] | null): string {
  if (role === 'ADMIN') return 'Admin';
  if (role === 'MANAGER') return 'Manager';
  if (role === 'MEMBER') return 'Member';
  return 'Operator';
}

export const AccessControlCard: React.FC<AccessControlCardProps> = ({
  currentAccount,
  allowAllMode,
  allowAllUntil,
  allowAllSetByRole,
  pendingDuration,
  onStageAction,
  onRequestToggleIndefinite,
  onNotify,
}) => {
  const admin = isAdmin(currentAccount);
  const maxDays = getAllowAllMaxDays(currentAccount.role);
  const dropdownMaxDays = getAllowAllDropdownMaxDays(currentAccount.role);

  const [selectedHours, setSelectedHours] = useState<string>('');
  const [selectedDays, setSelectedDays] = useState<string>('');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const initialNow = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(initialNow.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialNow.getMonth());
  const [pickedDate, setPickedDate] = useState<Date | null>(null);
  const [hour12, setHour12] = useState<number>(11);
  const [minute, setMinute] = useState<number>(59);
  const [meridiem, setMeridiem] = useState<'AM' | 'PM'>('PM');

  const now = new Date();
  const todayStart = startOfLocalDay(now);
  const maxAllowedDate = maxDays !== null ? new Date(now.getTime() + maxDays * 86_400_000) : null;

  const pickedTimestamp = useMemo(() => {
    if (!calendarOpen || !pickedDate) return null;
    const h24 = to24Hour(hour12, meridiem);
    return new Date(
      pickedDate.getFullYear(),
      pickedDate.getMonth(),
      pickedDate.getDate(),
      h24,
      minute,
      0,
      0
    );
  }, [calendarOpen, hour12, meridiem, minute, pickedDate]);

  const selectionError = useMemo(() => {
    if (!calendarOpen || !pickedTimestamp) return null;
    const targetMs = pickedTimestamp.getTime();
    if (targetMs <= Date.now()) {
      return { kind: 'past' as const, message: 'Pick a future date and time.' };
    }
    if (maxAllowedDate && targetMs > maxAllowedDate.getTime()) {
      return {
        kind: 'cap' as const,
        message: `You can only choose up to ${formatDateTime12h(maxAllowedDate.toISOString())}.`,
      };
    }
    return null;
  }, [calendarOpen, maxAllowedDate, pickedTimestamp]);

  const candidateTargetMs = useMemo(() => {
    if (selectedHours) {
      return Date.now() + Number(selectedHours) * 3_600_000;
    }
    if (selectedDays) {
      return Date.now() + Number(selectedDays) * 86_400_000;
    }
    if (calendarOpen && pickedTimestamp && !selectionError) {
      return pickedTimestamp.getTime();
    }
    return null;
  }, [calendarOpen, pickedTimestamp, selectedDays, selectedHours, selectionError]);

  const blockedByLongerActiveWindow = useMemo(() => {
    if (admin || !allowAllMode) return null;
    if (!allowAllUntil) {
      return 'Unlimited access is active. Only an Admin can change it.';
    }
    if (candidateTargetMs !== null) {
      const liveMs = Date.parse(allowAllUntil);
      if (Number.isFinite(liveMs) && candidateTargetMs < liveMs) {
        return `Already paused until ${formatDateTime12h(allowAllUntil)}. Choose a later time or ask an Admin.`;
      }
    }
    return null;
  }, [admin, allowAllMode, allowAllUntil, candidateTargetMs]);

  const canTurnOff = canTurnOffAllowAll(
    currentAccount.role,
    allowAllMode,
    allowAllSetByRole,
    allowAllUntil
  );

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(new Date(viewYear, viewMonth, d));
    }
    return cells;
  }, [viewMonth, viewYear]);

  const statusText = useMemo(() => {
    if (!allowAllMode) return 'Off';
    if (pendingDuration) {
      const unitLabel =
        pendingDuration.value === 1
          ? pendingDuration.unit.slice(0, -1)
          : pendingDuration.unit;
      return `Staged · ${pendingDuration.value} ${unitLabel} from Publish`;
    }
    if (allowAllUntil) {
      return `On · Until ${formatDateTime12h(allowAllUntil)}`;
    }
    return 'On · Until turned off';
  }, [allowAllMode, allowAllUntil, pendingDuration]);

  const handleHoursChange = (val: string) => {
    setSelectedHours(val);
    if (val) {
      setSelectedDays('');
      setCalendarOpen(false);
    }
  };

  const handleDaysChange = (val: string) => {
    setSelectedDays(val);
    if (val) {
      setSelectedHours('');
      setCalendarOpen(false);
    }
  };

  const handleToggleCalendar = () => {
    const next = !calendarOpen;
    setCalendarOpen(next);
    if (next) {
      setSelectedHours('');
      setSelectedDays('');
      if (!pickedDate) {
        setPickedDate(todayStart);
        setViewYear(todayStart.getFullYear());
        setViewMonth(todayStart.getMonth());
      }
    }
  };

  const handleSelectMax = () => {
    if (!maxDays) return;
    const maxDate = new Date(Date.now() + maxDays * 86_400_000);
    const localDay = startOfLocalDay(maxDate);
    const { hour12: h12, meridiem: mer } = from24Hour(maxDate.getHours());
    setPickedDate(localDay);
    setViewYear(localDay.getFullYear());
    setViewMonth(localDay.getMonth());
    setHour12(h12);
    setMinute(maxDate.getMinutes());
    setMeridiem(mer);
  };

  const handleStageTimed = () => {
    if (blockedByLongerActiveWindow) return;

    if (selectedHours) {
      const hrs = Number(selectedHours);
      onStageAction(`Pause access control for ${hrs} ${hrs === 1 ? 'hour' : 'hours'}`, [
        {
          kind: 'settings.update',
          patch: {
            allowAllMode: true,
            allowAllUntil: null,
            allowAllDuration: { unit: 'hours', value: hrs },
          },
        },
      ]);
      onNotify(`Saved ${hrs} ${hrs === 1 ? 'hour' : 'hours'} pause to draft`);
      setSelectedHours('');
      return;
    }

    if (selectedDays) {
      const days = Number(selectedDays);
      onStageAction(`Pause access control for ${days} ${days === 1 ? 'day' : 'days'}`, [
        {
          kind: 'settings.update',
          patch: {
            allowAllMode: true,
            allowAllUntil: null,
            allowAllDuration: { unit: 'days', value: days },
          },
        },
      ]);
      onNotify(`Saved ${days} ${days === 1 ? 'day' : 'days'} pause to draft`);
      setSelectedDays('');
      return;
    }

    if (calendarOpen && pickedTimestamp && !selectionError) {
      const iso = pickedTimestamp.toISOString();
      onStageAction(`Pause access control until ${formatDateTime12h(iso)}`, [
        {
          kind: 'settings.update',
          patch: {
            allowAllMode: true,
            allowAllUntil: iso,
            allowAllDuration: null,
          },
        },
      ]);
      onNotify(`Saved until ${formatDateTime12h(iso)} to draft`);
      setCalendarOpen(false);
    }
  };

  const handleTurnOff = () => {
    if (!canTurnOff) return;
    onStageAction('Turn off Allow All Mode', [
      {
        kind: 'settings.update',
        patch: {
          allowAllMode: false,
          allowAllUntil: null,
          allowAllDuration: null,
        },
      },
    ]);
    onNotify('Turn off saved to draft');
  };

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    const currentMonthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
    if (next < currentMonthStart) return;
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const canSaveDraft =
    !blockedByLongerActiveWindow &&
    !selectionError &&
    (Boolean(selectedHours) || Boolean(selectedDays) || (calendarOpen && Boolean(pickedTimestamp)));

  return (
    <section className="rounded-2xl card-surface p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm font-semibold text-ink">Allow All Mode</h2>
          <p className="text-xs text-ink-muted">
            Pause MAC access control so any device can connect.
          </p>
          <p className="text-xs font-medium text-ink">{statusText}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {allowAllMode && (
            <button
              type="button"
              disabled={!canTurnOff}
              onClick={handleTurnOff}
              className="h-9 px-3 rounded-xl border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Turn Off
            </button>
          )}
          {admin && onRequestToggleIndefinite && (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline text-xs text-ink-muted">Indefinite</span>
              <ToggleSwitch
                checked={allowAllMode && !allowAllUntil && !pendingDuration}
                onChange={(next) => onRequestToggleIndefinite(next)}
                label="Toggle Indefinite Allow All Mode"
              />
            </div>
          )}
        </div>
      </div>

      {allowAllMode && !canTurnOff && allowAllSetByRole && allowAllUntil && (
        <p className="text-xs text-ink-muted">
          Set by {formatRoleWord(allowAllSetByRole)} until {formatDateTime12h(allowAllUntil)}.
        </p>
      )}

      {/* Duration Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-hairline">
        <div className="space-y-1">
          <label htmlFor="allow-all-hours" className="block text-[11px] font-medium text-ink-muted">
            Hours
          </label>
          <select
            id="allow-all-hours"
            value={selectedHours}
            onChange={(e) => handleHoursChange(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink focus:border-ink"
          >
            <option value="">Select hours</option>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((h) => (
              <option key={h} value={String(h)}>
                {h} {h === 1 ? 'hour' : 'hours'}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="allow-all-days" className="block text-[11px] font-medium text-ink-muted">
            Days{maxDays !== null ? ` (max ${maxDays})` : ''}
          </label>
          <select
            id="allow-all-days"
            value={selectedDays}
            onChange={(e) => handleDaysChange(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink focus:border-ink"
          >
            <option value="">Select days</option>
            {Array.from({ length: dropdownMaxDays }, (_, idx) => idx + 1).map((d) => (
              <option key={d} value={String(d)}>
                {d} {d === 1 ? 'day' : 'days'}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-ink-muted">Date & Time</span>
          <button
            type="button"
            onClick={handleToggleCalendar}
            aria-expanded={calendarOpen}
            className={`w-full h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors ${
              calendarOpen
                ? 'border-ink bg-surface-2 text-ink'
                : 'border-hairline-strong bg-canvas text-ink hover:bg-surface-hover'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            <span>Pick a date and time</span>
          </button>
        </div>
      </div>

      {/* Calendar + 12-Hour AM/PM Time Picker */}
      {calendarOpen && (
        <div className="rounded-xl border border-hairline bg-canvas p-3.5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink">
              Start: Today ({MONTH_NAMES[todayStart.getMonth()].slice(0, 3)} {todayStart.getDate()})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                aria-label="Previous month"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-hairline text-ink-muted hover:text-ink hover:bg-surface-hover"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-xs font-semibold text-ink min-w-[110px] text-center">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                aria-label="Next month"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-hairline text-ink-muted hover:text-ink hover:bg-surface-hover"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_HEADERS.map((wd) => (
              <div key={wd} className="text-[11px] font-medium text-ink-subtle py-1">
                {wd}
              </div>
            ))}
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-9" />;
              }
              const disabled = cell < todayStart;
              const isToday = isSameLocalDay(cell, todayStart);
              const isSelected = pickedDate ? isSameLocalDay(cell, pickedDate) : false;
              const inRange =
                pickedDate !== null && cell > todayStart && cell < pickedDate;

              return (
                <button
                  key={cell.toISOString()}
                  type="button"
                  disabled={disabled}
                  onClick={() => setPickedDate(cell)}
                  className={`h-9 rounded-lg text-xs tabular-nums transition-colors ${
                    disabled
                      ? 'text-ink-subtle opacity-30 cursor-not-allowed'
                      : isSelected
                        ? 'bg-accent text-on-accent font-semibold'
                        : inRange
                          ? 'bg-surface-2 text-ink font-medium'
                          : isToday
                            ? 'border border-hairline-strong text-ink font-semibold hover:bg-surface-hover'
                            : 'text-ink hover:bg-surface-hover'
                  }`}
                >
                  {cell.getDate()}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">End time (12-hour)</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Hour"
                value={hour12}
                onChange={(e) => setHour12(Number(e.target.value))}
                className="h-9 px-2.5 rounded-lg border border-hairline-strong bg-surface text-xs text-ink tabular-nums"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <span className="text-xs text-ink-muted">:</span>
              <select
                aria-label="Minute"
                value={minute}
                onChange={(e) => setMinute(Number(e.target.value))}
                className="h-9 px-2.5 rounded-lg border border-hairline-strong bg-surface text-xs text-ink tabular-nums"
              >
                {Array.from({ length: 60 }, (_, idx) => idx).map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-lg border border-hairline-strong overflow-hidden">
                {(['AM', 'PM'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setMeridiem(period)}
                    className={`h-9 px-2.5 text-xs font-medium transition-colors ${
                      meridiem === period
                        ? 'bg-accent text-on-accent'
                        : 'bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Validation / Role Limit Messages */}
      {selectionError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas px-3 py-2.5">
          <p className="text-xs text-ink">{selectionError.message}</p>
          {selectionError.kind === 'cap' && maxAllowedDate && (
            <button
              type="button"
              onClick={handleSelectMax}
              className="h-8 px-3 rounded-lg border border-hairline-strong bg-surface text-xs font-medium text-ink hover:bg-surface-hover whitespace-nowrap"
            >
              Select max ({formatDateTime12h(maxAllowedDate.toISOString())})
            </button>
          )}
        </div>
      )}

      {!selectionError && blockedByLongerActiveWindow && (
        <p className="text-xs text-ink-muted">{blockedByLongerActiveWindow}</p>
      )}

      {/* Preview & Save to Draft Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-ink-muted">
          {candidateTargetMs && !selectionError
            ? selectedHours || selectedDays
              ? `Ends around ${formatDateTime12h(new Date(candidateTargetMs).toISOString())} once published`
              : `Until ${formatDateTime12h(new Date(candidateTargetMs).toISOString())}`
            : ''}
        </span>
        <button
          type="button"
          disabled={!canSaveDraft}
          onClick={handleStageTimed}
          className="h-9 px-4 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:bg-accent-hover disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
        >
          Save to Draft
        </button>
      </div>
    </section>
  );
};
