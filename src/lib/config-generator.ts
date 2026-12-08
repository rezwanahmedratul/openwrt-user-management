import type { Device, Group } from './types.js';
import { hasActiveSchedule } from './validators.js';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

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
  return sha256Hex(combined);
}
