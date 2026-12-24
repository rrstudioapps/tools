// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Tempo di trasferimento: dimensione in byte, velocità in bit al secondo, perdita per intestazioni e protocolli in percentuale.

export const SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'KiB', 'MiB', 'GiB', 'TiB'] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];
export const SPEED_UNITS = ['kbit/s', 'Mbit/s', 'Gbit/s', 'KB/s', 'MB/s', 'GB/s', 'KiB/s', 'MiB/s'] as const;
export type SpeedUnit = (typeof SPEED_UNITS)[number];

/** Byte per unità: decimali (SI, base 1000) e binari (IEC 80000-13, base 1024). */
export const SIZE_BYTES: Record<SizeUnit, number> = {
  B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4,
};

/** Bit al secondo per unità. */
export const SPEED_BITS: Record<SpeedUnit, number> = {
  'kbit/s': 1e3, 'Mbit/s': 1e6, 'Gbit/s': 1e9, 'KB/s': 8e3, 'MB/s': 8e6, 'GB/s': 8e9, 'KiB/s': 8 * 1024, 'MiB/s': 8 * 1024 ** 2,
};

export const MAX_BYTES = 1e18;
export const MAX_BITS_PER_SECOND = 1e15;
export const MAX_OVERHEAD = 90;

/** Velocità nominali di riferimento (bit al secondo), in download o di picco dichiarato. */
export const CONNECTIONS = [
  { id: 'adsl', bps: 20e6 },
  { id: 'mobile4g', bps: 50e6 },
  { id: 'fttc', bps: 100e6 },
  { id: 'mobile5g', bps: 300e6 },
  { id: 'usb2', bps: 480e6 },
  { id: 'ftth1', bps: 1e9 },
  { id: 'ftth25', bps: 2.5e9 },
  { id: 'usb3', bps: 5e9 },
] as const;

type Parse = (s: string) => number | null;

/** Byte del file; null se il testo non è un numero positivo entro il limite. */
export function sizeInBytes(text: string, unit: SizeUnit, parse: Parse): number | null {
  const v = parse(text);
  if (v === null || v <= 0) return null;
  const bytes = v * SIZE_BYTES[unit];
  return bytes <= MAX_BYTES ? bytes : null;
}

export function bitsPerSecond(text: string, unit: SpeedUnit, parse: Parse): number | null {
  const v = parse(text);
  if (v === null || v <= 0) return null;
  const bps = v * SPEED_BITS[unit];
  return bps >= 1 && bps <= MAX_BITS_PER_SECOND ? bps : null;
}

/** Perdita in percentuale (vuoto = 0). */
export function parseOverhead(text: string, parse: Parse): number | null {
  if (text.trim() === '') return 0;
  const v = parse(text);
  return v === null || v < 0 || v > MAX_OVERHEAD ? null : v;
}

/** Secondi necessari a trasferire `bytes` alla velocità nominale `bps` con la perdita indicata. */
export function transferSeconds(bytes: number, bps: number, overhead: number): number {
  return (bytes * 8) / (bps * (1 - overhead / 100));
}

export type DurationPart = 'd' | 'h' | 'min' | 's';

/**
 * Scompone i secondi in giorni, ore, minuti e secondi (solo le parti non nulle). Sotto il minuto restano i decimali;
 * oltre si arrotonda al secondo intero.
 */
export function durationParts(seconds: number): { unit: DurationPart; value: number }[] {
  if (seconds < 59.95) return [{ unit: 's', value: seconds }];
  let rest = Math.round(seconds);
  const out: { unit: DurationPart; value: number }[] = [];
  for (const [unit, size] of [['d', 86_400], ['h', 3600], ['min', 60], ['s', 1]] as const) {
    const value = Math.floor(rest / size);
    rest -= value * size;
    if (value) out.push({ unit, value });
  }
  return out;
}
