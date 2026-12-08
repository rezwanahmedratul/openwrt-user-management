import { formatDateTime12h } from './format.js';
import { getAllowAllMaxDays, getRoleRank } from './rbac.js';
import type { AccountRole, AllowAllDurationSpec } from './types.js';

export const ALLOW_ALL_HOUR_PRESETS = [1, 2, 3, 6, 8, 12] as const;

export type AllowAllPolicyError =
  | { valid: false; code: 'validation' | 'permission' | 'conflict'; error: string };

export type AllowAllPolicySuccess = {
  valid: true;
  targetIso: string;
};

export type AllowAllPolicyResult = AllowAllPolicySuccess | AllowAllPolicyError;

export function to24Hour(hour12: number, meridiem: 'AM' | 'PM'): number {
  if (meridiem === 'AM') return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

export function from24Hour(hour24: number): { hour12: number; meridiem: 'AM' | 'PM' } {
  if (hour24 === 0) return { hour12: 12, meridiem: 'AM' };
  if (hour24 < 12) return { hour12: hour24, meridiem: 'AM' };
  if (hour24 === 12) return { hour12: 12, meridiem: 'PM' };
  return { hour12: hour24 - 12, meridiem: 'PM' };
}

export function checkMaxWinsPrecedence(input: {
  role: AccountRole;
  targetMs: number;
  liveAllowAllMode: boolean;
  liveAllowAllUntil: string | null;
}): { valid: true } | AllowAllPolicyError {
  if (input.role === 'ADMIN' || !input.liveAllowAllMode) {
    return { valid: true };
  }
  if (!input.liveAllowAllUntil) {
    return {
      valid: false,
      code: 'conflict',
      error: 'Unlimited access is currently active.',
    };
  }
  const liveUntilMs = Date.parse(input.liveAllowAllUntil);
  if (Number.isFinite(liveUntilMs) && input.targetMs < liveUntilMs) {
    return {
      valid: false,
      code: 'conflict',
      error: `A longer access window is already active until ${formatDateTime12h(input.liveAllowAllUntil)}.`,
    };
  }
  return { valid: true };
}

export function validateAllowAllTarget(input: {
  role: AccountRole;
  targetMs: number;
  liveAllowAllMode: boolean;
  liveAllowAllUntil: string | null;
  nowMs?: number;
}): AllowAllPolicyResult {
  const nowMs = input.nowMs ?? Date.now();
  if (!Number.isFinite(input.targetMs)) {
    return { valid: false, code: 'validation', error: 'Invalid expiration date and time' };
  }
  if (input.targetMs <= nowMs) {
    return {
      valid: false,
      code: 'validation',
      error: 'Chosen end date and time has already passed. Pick a future time.',
    };
  }
  const maxDays = getAllowAllMaxDays(input.role);
  if (maxDays !== null && input.targetMs > nowMs + maxDays * 86_400_000) {
    return {
      valid: false,
      code: 'permission',
      error: `${input.role} can only choose up to ${formatDateTime12h(
        new Date(nowMs + maxDays * 86_400_000).toISOString()
      )}`,
    };
  }
  const maxWins = checkMaxWinsPrecedence(input);
  if (!maxWins.valid) return maxWins;

  return { valid: true, targetIso: new Date(input.targetMs).toISOString() };
}

export function validateAllowAllDuration(input: {
  role: AccountRole;
  unit: 'hours' | 'days';
  value: number;
  liveAllowAllMode: boolean;
  liveAllowAllUntil: string | null;
  nowMs?: number;
}): AllowAllPolicyResult {
  const nowMs = input.nowMs ?? Date.now();
  const maxDays = getAllowAllMaxDays(input.role);

  if (
    (input.unit !== 'hours' && input.unit !== 'days') ||
    !Number.isInteger(input.value) ||
    input.value < 1
  ) {
    return { valid: false, code: 'validation', error: 'Invalid duration preset' };
  }

  let targetMs: number;
  if (input.unit === 'hours') {
    if (input.value > 12) {
      return {
        valid: false,
        code: 'validation',
        error: 'Hours selection must be between 1 and 12',
      };
    }
    targetMs = nowMs + input.value * 3_600_000;
  } else {
    if (maxDays !== null && input.value > maxDays) {
      return {
        valid: false,
        code: 'permission',
        error: `${input.role} can pause access control for at most ${maxDays} days`,
      };
    }
    if (input.value > 3650) {
      return {
        valid: false,
        code: 'validation',
        error: 'Days selection exceeds allowed range',
      };
    }
    targetMs = nowMs + input.value * 86_400_000;
  }

  const maxWins = checkMaxWinsPrecedence({
    role: input.role,
    targetMs,
    liveAllowAllMode: input.liveAllowAllMode,
    liveAllowAllUntil: input.liveAllowAllUntil,
  });
  if (!maxWins.valid) return maxWins;

  return { valid: true, targetIso: new Date(targetMs).toISOString() };
}

export function validateAllowAllTurnOff(input: {
  role: AccountRole;
  liveAllowAllMode: boolean;
  liveAllowAllUntil: string | null;
  liveAllowAllSetByRole: AccountRole | null;
}): { valid: true } | { valid: false; error: string } {
  if (input.role === 'ADMIN' || !input.liveAllowAllMode) {
    return { valid: true };
  }
  if (!input.liveAllowAllUntil) {
    return {
      valid: false,
      error: 'Unlimited access is active and can only be turned off by an ADMIN.',
    };
  }
  if (getRoleRank(input.role) < getRoleRank(input.liveAllowAllSetByRole)) {
    return {
      valid: false,
      error: `Access control is currently paused by ${input.liveAllowAllSetByRole} until ${formatDateTime12h(input.liveAllowAllUntil)} and cannot be turned off early.`,
    };
  }
  return { valid: true };
}

export function formatAllowAllStatusText(input: {
  allowAllMode: boolean;
  allowAllUntil: string | null;
  pendingDuration: AllowAllDurationSpec | null;
}): string {
  if (!input.allowAllMode) return 'Off';
  if (input.pendingDuration) {
    const unitLabel =
      input.pendingDuration.value === 1
        ? input.pendingDuration.unit.slice(0, -1)
        : input.pendingDuration.unit;
    return `Staged · ${input.pendingDuration.value} ${unitLabel} from Publish`;
  }
  if (input.allowAllUntil) {
    return `On · Until ${formatDateTime12h(input.allowAllUntil)}`;
  }
  return 'On · Until turned off';
}
