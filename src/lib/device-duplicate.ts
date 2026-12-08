import { formatDuplicateResult, isAdmin } from './rbac.js';
import type {
  Account,
  Device,
  DuplicateCheckResponse,
  DuplicateFieldStatus,
} from './types.js';

export interface DuplicateLookupResult {
  mac: DuplicateFieldStatus;
  name: DuplicateFieldStatus;
  needsServerCheck: boolean;
}

export function checkLocalDeviceDuplicate(input: {
  account: Account;
  mac: string | null;
  name: string;
  excludeDeviceId?: string;
  localDevices: Device[];
}): DuplicateLookupResult {
  const admin = isAdmin(input.account);
  const macMatch = input.mac
    ? input.localDevices.find((d) => d.mac === input.mac && d.id !== input.excludeDeviceId) ?? null
    : null;
  const nameMatch = input.name
    ? input.localDevices.find(
        (d) =>
          d.name.toLowerCase() === input.name.toLowerCase() &&
          d.id !== input.excludeDeviceId
      ) ?? null
    : null;

  const macResult = formatDuplicateResult(
    input.account,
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
  const nameResult = formatDuplicateResult(
    input.account,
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

  const macResolvedLocally = admin || !input.mac || macResult.exists;
  const nameResolvedLocally = admin || !input.name || nameResult.exists;

  return {
    mac: macResult,
    name: nameResult,
    needsServerCheck: !(macResolvedLocally && nameResolvedLocally),
  };
}

export async function resolveDeviceDuplicate(input: {
  account: Account;
  mac: string | null;
  name: string;
  excludeDeviceId?: string;
  localDevices: Device[];
  serverCheck: (params: {
    mac?: string;
    name?: string;
    excludeId?: string;
  }) => Promise<DuplicateCheckResponse>;
}): Promise<{ mac: DuplicateFieldStatus; name: DuplicateFieldStatus }> {
  const local = checkLocalDeviceDuplicate(input);
  if (!local.needsServerCheck) {
    return { mac: local.mac, name: local.name };
  }
  const res = await input.serverCheck({
    mac: input.mac ?? undefined,
    name: input.name || undefined,
    excludeId: input.excludeDeviceId,
  });
  return {
    mac: res.mac.hidden ? res.mac : local.mac,
    name: res.name.hidden ? res.name : local.name,
  };
}
