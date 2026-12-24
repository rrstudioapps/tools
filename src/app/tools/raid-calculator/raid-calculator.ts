// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Capacità e tolleranza ai guasti dei livelli RAID e RAID-Z. Logica pura, dimensioni in byte.
 * Ipotesi (dichiarata nella pagina): ogni disco dell'array conta quanto il più piccolo, come fanno i controller
 * hardware e mdadm per i livelli con ridondanza.
 */

export const LEVELS = ['raid0', 'raid1', 'raid5', 'raid6', 'raid10', 'raid50', 'raid60', 'raidz1', 'raidz2', 'raidz3'] as const;
export type Level = (typeof LEVELS)[number];

export const UNITS = { TB: 1e12, GB: 1e9, TiB: 2 ** 40 } as const;
export type Unit = keyof typeof UNITS;

export const MAX_DISKS = 256;
/** Dimensione massima di un disco: 1000 TB. */
export const MAX_DISK_BYTES = 1e15;

export interface DiskGroup {
  count: number;
  /** Byte per disco. */
  size: number;
}

/** Livelli in cui si sceglie il numero di gruppi (sotto-array o vdev). */
export const GROUPED: readonly Level[] = ['raid50', 'raid60', 'raidz1', 'raidz2', 'raidz3'];

/** Dischi di ridondanza per gruppo (livelli a parità). */
const PARITY: Partial<Record<Level, number>> = { raid5: 1, raid6: 2, raid50: 1, raid60: 2, raidz1: 1, raidz2: 2, raidz3: 3 };

/** Minimo di dischi per gruppo (RAID-Z: uno più della parità, come da manuale di OpenZFS). */
export const MIN_PER_GROUP: Record<Level, number> = {
  raid0: 2, raid1: 2, raid5: 3, raid6: 4, raid10: 4, raid50: 3, raid60: 4, raidz1: 2, raidz2: 3, raidz3: 4,
};

export function minGroups(level: Level): number {
  return level === 'raid50' || level === 'raid60' ? 2 : 1;
}

export type RaidError = 'noDisks' | 'badDisk' | 'tooMany' | 'tooFew' | 'odd' | 'badGroups' | 'uneven' | 'perGroup';

export interface RaidResult {
  disks: number;
  groups: number;
  perGroup: number;
  /** Byte contati per ogni disco (il più piccolo). */
  member: number;
  /** Somma dei dischi dell'array, senza gli spare. */
  raw: number;
  usable: number;
  /** Spazio usato da copie o parità. */
  redundancy: number;
  /** Spazio non usato perché i dischi non sono uguali. */
  unused: number;
  spare: number;
  /** Utile / (dischi dell'array + spare), da 0 a 1. */
  efficiency: number;
  /** Guasti sempre sopportati, qualunque disco si rompa. */
  safeFailures: number;
  /** Guasti sopportati nel caso più fortunato. */
  maxFailures: number;
  /** C'è uno spare più piccolo dello spazio usato su ogni disco: non potrebbe sostituirlo. */
  smallSpare: boolean;
}

const validGroup = (g: DiskGroup): boolean => Number.isInteger(g.count) && g.count >= 1 && g.size > 0 && g.size <= MAX_DISK_BYTES;

export function computeRaid(level: Level, disks: readonly DiskGroup[], groups = 1, spares: DiskGroup | null = null): RaidResult | { error: RaidError } {
  if (disks.length === 0) return { error: 'noDisks' };
  if (!disks.every(validGroup) || (spares && !validGroup(spares))) return { error: 'badDisk' };
  const n = disks.reduce((s, d) => s + d.count, 0);
  if (n + (spares?.count ?? 0) > MAX_DISKS) return { error: 'tooMany' };
  const g = GROUPED.includes(level) ? groups : 1;
  if (!Number.isInteger(g) || g < minGroups(level)) return { error: 'badGroups' };
  if (n < MIN_PER_GROUP[level] * minGroups(level)) return { error: 'tooFew' };
  if (level === 'raid10' && n % 2 !== 0) return { error: 'odd' };
  if (n % g !== 0) return { error: 'uneven' };
  const perGroup = n / g;
  if (perGroup < MIN_PER_GROUP[level]) return { error: 'perGroup' };

  const member = Math.min(...disks.map((d) => d.size));
  const raw = disks.reduce((s, d) => s + d.count * d.size, 0);
  const parity = PARITY[level] ?? 0;
  let dataDisks: number;
  let safe: number;
  let max: number;
  if (level === 'raid0') {
    dataDisks = n;
    safe = max = 0;
  } else if (level === 'raid1') {
    dataDisks = 1;
    safe = max = n - 1;
  } else if (level === 'raid10') {
    dataDisks = n / 2;
    safe = 1;
    max = n / 2;
  } else {
    dataDisks = g * (perGroup - parity);
    safe = parity;
    max = parity * g;
  }
  const usable = dataDisks * member;
  const spare = spares ? spares.count * spares.size : 0;
  return {
    disks: n,
    groups: g,
    perGroup,
    member,
    raw,
    usable,
    redundancy: n * member - usable,
    unused: raw - n * member,
    spare,
    efficiency: usable / (raw + spare),
    safeFailures: safe,
    maxFailures: max,
    smallSpare: !!spares && level !== 'raid0' && spares.size < member,
  };
}

/** Il numero di gruppi più piccolo con cui il livello funziona con `n` dischi; il minimo del livello se nessuno. */
export function defaultGroups(level: Level, n: number): number {
  const from = minGroups(level);
  for (let g = from; g * MIN_PER_GROUP[level] <= n; g++) if (n % g === 0) return g;
  return from;
}
