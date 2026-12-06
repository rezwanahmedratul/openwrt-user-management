import crypto from 'node:crypto';
import type { Device, Group } from './types.js';
import { hasActiveSchedule } from './validators.js';

function escapeUciSingleQuoted(value: string): string {
  return value.replace(/'/g, '').replace(/[\r\n]/g, ' ').trim();
}

/**
 * Generates deterministic /etc/ethers content (`<MAC> <Sanitized_Name>`),
 * sorted alphabetically by name (case-insensitive) then by MAC.
 */
export function generateEthers(devices: Pick<Device, 'mac' | 'name'>[]): string {
  const sorted = [...devices].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.mac.localeCompare(b.mac);
  });

  if (sorted.length === 0) {
    return '';
  }

  return `${sorted.map((d) => `${d.mac} ${d.name}`).join('\n')}\n`;
}

export interface GenerateFirewallParams {
  baseFirewallTemplate: string;
  groups: Group[];
  devices: Device[];
  allowAllMode: boolean;
}

/**
 * Generates OpenWrt UCI /etc/config/firewall output:
 * - Starts with Base Firewall Template
 * - Emits one `config rule` per enabled Group with >= 1 allowed DEVICE
 * - Safety: omits any disabled Group or Group with 0 allowed DEVICEs
 * - Emits optional schedule fields + `option utc_time '0'` when schedule is active
 * - Emits 'Allow Ungrouped' rule if >= 1 allowed ungrouped DEVICE exists
 * - Appends `config forwarding` (lan -> wan) if Allow All Mode is ON
 */
export function generateFirewall(params: GenerateFirewallParams): string {
  const { baseFirewallTemplate, groups, devices, allowAllMode } = params;
  const blocks: string[] = [];

  const trimmedBase = baseFirewallTemplate.trimEnd();
  if (trimmedBase.length > 0) {
    blocks.push(trimmedBase);
  }

  const sortedGroups = [...groups].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
  );

  for (const group of sortedGroups) {
    if (!group.enabled) continue;

    const allowedMacs = devices
      .filter((d) => d.groupId === group.id && d.enabled)
      .map((d) => d.mac)
      .sort((a, b) => a.localeCompare(b));

    // Safety invariant: never emit an ACCEPT rule with zero src_mac entries
    if (allowedMacs.length === 0) continue;

    const lines: string[] = [
      'config rule',
      `\toption name '${escapeUciSingleQuoted(group.name)}'`,
      "\toption src 'lan'",
      "\toption dest 'wan'",
      "\toption target 'ACCEPT'",
      "\toption enabled '1'",
      "\tlist proto 'all'",
    ];

    if (hasActiveSchedule(group)) {
      if (group.startDate) lines.push(`\toption start_date '${escapeUciSingleQuoted(group.startDate)}'`);
      if (group.stopDate) lines.push(`\toption stop_date '${escapeUciSingleQuoted(group.stopDate)}'`);
      if (group.startTime) lines.push(`\toption start_time '${escapeUciSingleQuoted(group.startTime)}'`);
      if (group.stopTime) lines.push(`\toption stop_time '${escapeUciSingleQuoted(group.stopTime)}'`);
      if (group.weekdays.length > 0) {
        lines.push(`\toption weekdays '${group.weekdays.join(' ')}'`);
      }
      lines.push("\toption utc_time '0'");
    }

    for (const mac of allowedMacs) {
      lines.push(`\tlist src_mac '${mac}'`);
    }

    blocks.push(lines.join('\n'));
  }

  const ungroupedAllowedMacs = devices
    .filter((d) => d.groupId === null && d.enabled)
    .map((d) => d.mac)
    .sort((a, b) => a.localeCompare(b));

  if (ungroupedAllowedMacs.length > 0) {
    const lines: string[] = [
      'config rule',
      "\toption name 'Allow Ungrouped'",
      "\toption src 'lan'",
      "\toption dest 'wan'",
      "\toption target 'ACCEPT'",
      "\toption enabled '1'",
      "\tlist proto 'all'",
      ...ungroupedAllowedMacs.map((mac) => `\tlist src_mac '${mac}'`),
    ];
    blocks.push(lines.join('\n'));
  }

  if (allowAllMode) {
    blocks.push(
      [
        'config forwarding',
        "\toption src 'lan'",
        "\toption dest 'wan'",
      ].join('\n')
    );
  }

  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

/**
 * Computes combined SHA-256 hash matching scripts/sync-config.sh verify_checksum():
 *   printf "firewall:\n" + firewallText + "\n---\nethers:\n" + ethersText
 */
export function computeConfigHash(firewallText: string, ethersText: string): string {
  const combined = `firewall:\n${firewallText}\n---\nethers:\n${ethersText}`;
  return crypto.createHash('sha256').update(combined, 'utf8').digest('hex');
}
