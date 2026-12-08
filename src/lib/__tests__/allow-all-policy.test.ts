import { expect, test } from 'bun:test';
import {
  formatAllowAllStatusText,
  from24Hour,
  to24Hour,
  validateAllowAllDuration,
  validateAllowAllTarget,
  validateAllowAllTurnOff,
} from '../allow-all-policy';

test('to24Hour and from24Hour convert 12-hour and 24-hour clocks symmetrically', () => {
  expect(to24Hour(12, 'AM')).toBe(0);
  expect(to24Hour(1, 'AM')).toBe(1);
  expect(to24Hour(12, 'PM')).toBe(12);
  expect(to24Hour(11, 'PM')).toBe(23);

  expect(from24Hour(0)).toEqual({ hour12: 12, meridiem: 'AM' });
  expect(from24Hour(1)).toEqual({ hour12: 1, meridiem: 'AM' });
  expect(from24Hour(12)).toEqual({ hour12: 12, meridiem: 'PM' });
  expect(from24Hour(23)).toEqual({ hour12: 11, meridiem: 'PM' });
});

test('validateAllowAllTarget enforces future timestamps, role caps, and max-wins precedence', () => {
  const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
  const past = validateAllowAllTarget({
    role: 'ADMIN',
    targetMs: nowMs - 1000,
    liveAllowAllMode: false,
    liveAllowAllUntil: null,
    nowMs,
  });
  expect(past.valid).toBe(false);
  if (!past.valid) expect(past.code).toBe('validation');

  const memberOverCap = validateAllowAllTarget({
    role: 'MEMBER',
    targetMs: nowMs + 4 * 86_400_000,
    liveAllowAllMode: false,
    liveAllowAllUntil: null,
    nowMs,
  });
  expect(memberOverCap.valid).toBe(false);
  if (!memberOverCap.valid) expect(memberOverCap.code).toBe('permission');

  const shorterThanLive = validateAllowAllTarget({
    role: 'MANAGER',
    targetMs: nowMs + 2 * 3_600_000,
    liveAllowAllMode: true,
    liveAllowAllUntil: new Date(nowMs + 5 * 3_600_000).toISOString(),
    nowMs,
  });
  expect(shorterThanLive.valid).toBe(false);
  if (!shorterThanLive.valid) expect(shorterThanLive.code).toBe('conflict');

  const adminShortensOk = validateAllowAllTarget({
    role: 'ADMIN',
    targetMs: nowMs + 2 * 3_600_000,
    liveAllowAllMode: true,
    liveAllowAllUntil: new Date(nowMs + 5 * 3_600_000).toISOString(),
    nowMs,
  });
  expect(adminShortensOk.valid).toBe(true);
});

test('validateAllowAllDuration and validateAllowAllTurnOff enforce role bounds and hierarchy', () => {
  const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
  const hrsOk = validateAllowAllDuration({
    role: 'MEMBER',
    unit: 'hours',
    value: 6,
    liveAllowAllMode: false,
    liveAllowAllUntil: null,
    nowMs,
  });
  expect(hrsOk.valid).toBe(true);

  const memberOverDays = validateAllowAllDuration({
    role: 'MEMBER',
    unit: 'days',
    value: 5,
    liveAllowAllMode: false,
    liveAllowAllUntil: null,
    nowMs,
  });
  expect(memberOverDays.valid).toBe(false);

  const memberCannotCancelManager = validateAllowAllTurnOff({
    role: 'MEMBER',
    liveAllowAllMode: true,
    liveAllowAllUntil: '2099-01-01T00:00:00.000Z',
    liveAllowAllSetByRole: 'MANAGER',
  });
  expect(memberCannotCancelManager.valid).toBe(false);

  const managerCanCancelMember = validateAllowAllTurnOff({
    role: 'MANAGER',
    liveAllowAllMode: true,
    liveAllowAllUntil: '2099-01-01T00:00:00.000Z',
    liveAllowAllSetByRole: 'MEMBER',
  });
  expect(managerCanCancelMember.valid).toBe(true);

  expect(
    formatAllowAllStatusText({
      allowAllMode: true,
      allowAllUntil: null,
      pendingDuration: { unit: 'hours', value: 1 },
    })
  ).toBe('Staged · 1 hour from Publish');
});
