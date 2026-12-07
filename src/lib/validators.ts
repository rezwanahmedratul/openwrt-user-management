import type { AccountRole, Weekday } from './types.js';

export const MAX_INT32 = 2_147_483_647;
export const MAX_GROUP_NAME_LENGTH = 60;
export const MAX_GROUP_DESCRIPTION_LENGTH = 500;
export const MAX_TEMPLATE_LENGTH = 65_536;
export const MAX_SYNC_ERROR_LENGTH = 1_000;

export function isValidAccountRole(value: unknown): value is AccountRole {
  return value === 'ADMIN' || value === 'MANAGER' || value === 'MEMBER';
}

export function clampInt32(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const int = Math.trunc(num);
  if (int < 0) return 0;
  if (int > MAX_INT32) return MAX_INT32;
  return int;
}

export const ALL_WEEKDAYS: readonly Weekday[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

const MAC_HEX_ONLY_RE = /^[0-9A-Fa-f]{12}$/;
const MAC_SEP_RE = /^([0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Normalizes a MAC address from AA:BB:CC:DD:EE:FF, AA-BB-CC-DD-EE-FF, or AABBCCDDEEFF
 * into canonical uppercase AA:BB:CC:DD:EE:FF format. Returns null if invalid.
 */
export function normalizeMac(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (MAC_SEP_RE.test(trimmed)) {
    return trimmed.replace(/-/g, ':').toUpperCase();
  }

  if (MAC_HEX_ONLY_RE.test(trimmed)) {
    const upper = trimmed.toUpperCase();
    return upper.match(/.{1,2}/g)!.join(':');
  }

  return null;
}

/**
 * Splits a normalized or partial MAC string into 6 two-character uppercase hex octets.
 */
export function macToOctets(mac: string | null | undefined): string[] {
  if (!mac) return ['', '', '', '', '', ''];
  const normalized = normalizeMac(mac);
  if (normalized) return normalized.split(':');
  const hex = mac.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().slice(0, 12);
  const octets: string[] = [];
  for (let i = 0; i < 6; i++) {
    octets.push(hex.slice(i * 2, i * 2 + 2));
  }
  return octets;
}

/**
 * Sanitizes a device name for /etc/ethers compatibility:
 * spaces -> '_', removes characters outside [A-Za-z0-9_-], collapses repeated underscores.
 */
export function sanitizeEthersName(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 64);
}

export interface SmartPasteResult {
  mac: string | null;
  octets: string[];
  name: string | null;
}

/**
 * Parses an ethers-style paste line ("<MAC> <Name>" or "<Name> <MAC>")
 * or a standalone MAC address in colon, hyphen, or plain 12-hex format.
 */
export function parseSmartPaste(input: string): SmartPasteResult {
  const firstLine = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));

  if (!firstLine) {
    return { mac: null, octets: ['', '', '', '', '', ''], name: null };
  }

  // Try standalone MAC first
  const directMac = normalizeMac(firstLine);
  if (directMac) {
    return { mac: directMac, octets: directMac.split(':'), name: null };
  }

  // Split by whitespace, tab, or comma
  const tokens = firstLine.split(/[\s,]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const candidateMac = normalizeMac(tokens[i]);
    if (candidateMac) {
      const remaining = tokens.filter((_, idx) => idx !== i).join(' ');
      const sanitized = sanitizeEthersName(remaining);
      return {
        mac: candidateMac,
        octets: candidateMac.split(':'),
        name: sanitized || null,
      };
    }
  }

  return { mac: null, octets: ['', '', '', '', '', ''], name: null };
}

export interface ParsedBulkRow {
  lineNumber: number;
  raw: string;
  mac: string | null;
  name: string;
  error: string | null;
  duplicateInBatch: boolean;
}

/**
 * Parses multi-line bulk import input (`<MAC> <Name>` per line).
 * Skips blank lines and lines starting with `#`.
 */
export function parseBulkImportLines(text: string): ParsedBulkRow[] {
  const lines = text.split(/\r?\n/);
  const seenMacs = new Set<string>();
  const seenNames = new Set<string>();
  const results: ParsedBulkRow[] = [];

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const lineNumber = index + 1;
    const parsed = parseSmartPaste(trimmed);

    if (!parsed.mac) {
      results.push({
        lineNumber,
        raw: trimmed,
        mac: null,
        name: '',
        error: 'Invalid or missing MAC address',
        duplicateInBatch: false,
      });
      return;
    }

    if (!parsed.name) {
      results.push({
        lineNumber,
        raw: trimmed,
        mac: parsed.mac,
        name: '',
        error: 'Missing valid device name',
        duplicateInBatch: false,
      });
      return;
    }

    const nameKey = parsed.name.toLowerCase();
    if (seenMacs.has(parsed.mac)) {
      results.push({
        lineNumber,
        raw: trimmed,
        mac: parsed.mac,
        name: parsed.name,
        error: 'Duplicate MAC address in batch',
        duplicateInBatch: true,
      });
      return;
    }

    if (seenNames.has(nameKey)) {
      results.push({
        lineNumber,
        raw: trimmed,
        mac: parsed.mac,
        name: parsed.name,
        error: 'Duplicate device name in batch',
        duplicateInBatch: true,
      });
      return;
    }

    seenMacs.add(parsed.mac);
    seenNames.add(nameKey);

    results.push({
      lineNumber,
      raw: trimmed,
      mac: parsed.mac,
      name: parsed.name,
      error: null,
      duplicateInBatch: false,
    });
  });

  return results;
}

export interface GroupScheduleInput {
  startDate?: string | null;
  stopDate?: string | null;
  startTime?: string | null;
  stopTime?: string | null;
  weekdays?: string[] | null;
}

export interface ValidatedSchedule {
  startDate: string | null;
  stopDate: string | null;
  startTime: string | null;
  stopTime: string | null;
  weekdays: Weekday[];
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function validateGroupSchedule(input: GroupScheduleInput): {
  valid: boolean;
  error?: string;
  value: ValidatedSchedule;
} {
  const startDate = input.startDate?.trim() || null;
  const stopDate = input.stopDate?.trim() || null;
  const startTime = input.startTime?.trim() || null;
  const stopTime = input.stopTime?.trim() || null;

  if (startDate && !isValidCalendarDate(startDate)) {
    return {
      valid: false,
      error: 'Start date must be a valid YYYY-MM-DD calendar date',
      value: { startDate: null, stopDate: null, startTime: null, stopTime: null, weekdays: [] },
    };
  }
  if (stopDate && !isValidCalendarDate(stopDate)) {
    return {
      valid: false,
      error: 'Stop date must be a valid YYYY-MM-DD calendar date',
      value: { startDate: null, stopDate: null, startTime: null, stopTime: null, weekdays: [] },
    };
  }
  if (startDate && stopDate && startDate > stopDate) {
    return {
      valid: false,
      error: 'Start date cannot be after stop date',
      value: { startDate: null, stopDate: null, startTime: null, stopTime: null, weekdays: [] },
    };
  }
  if (startTime && !TIME_RE.test(startTime)) {
    return {
      valid: false,
      error: 'Start time must be HH:MM (24-hour)',
      value: { startDate: null, stopDate: null, startTime: null, stopTime: null, weekdays: [] },
    };
  }
  if (stopTime && !TIME_RE.test(stopTime)) {
    return {
      valid: false,
      error: 'Stop time must be HH:MM (24-hour)',
      value: { startDate: null, stopDate: null, startTime: null, stopTime: null, weekdays: [] },
    };
  }

  const rawWeekdays = input.weekdays ?? [];
  const validSet = new Set<string>(ALL_WEEKDAYS);
  const deduped: Weekday[] = [];
  for (const day of ALL_WEEKDAYS) {
    if (rawWeekdays.includes(day) && validSet.has(day)) {
      deduped.push(day);
    }
  }

  return {
    valid: true,
    value: {
      startDate,
      stopDate,
      startTime,
      stopTime,
      weekdays: deduped,
    },
  };
}

export function hasActiveSchedule(group: {
  startDate: string | null;
  stopDate: string | null;
  startTime: string | null;
  stopTime: string | null;
  weekdays: Weekday[];
}): boolean {
  return Boolean(
    group.startDate ||
      group.stopDate ||
      group.startTime ||
      group.stopTime ||
      (group.weekdays && group.weekdays.length > 0)
  );
}
