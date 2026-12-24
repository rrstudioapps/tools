// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Costo dell'elettricità degli apparecchi: potenze in decimi di watt, tempi in minuti, prezzo in milionesimi di euro.
// I conti si fanno sull'energia di una settimana (intera); l'anno vale 365 giorni e il mese un dodicesimo dell'anno.

export const MAX_ROWS = 30;
export const MAX_WATTS = 100_000;
export const MAX_QUANTITY = 999;
export const MAX_PRICE = 100;
const WEEK_MINUTES = 7 * 1440;

export interface Device {
  name: string;
  watts: string;
  /** Ore di uso in un giorno in cui l'apparecchio si usa. */
  hours: string;
  /** Giorni di uso alla settimana (1-7). */
  days: string;
  /** Potenza assorbita quando non è in uso (vuoto = 0, cioè staccato). */
  standby: string;
  /** Apparecchi uguali (vuoto = 1). */
  quantity: string;
}

export const emptyDevice = (): Device => ({ name: '', watts: '', hours: '', days: '7', standby: '', quantity: '' });

export type DeviceField = 'watts' | 'hours' | 'days' | 'standby' | 'quantity';

/** Energia di una settimana in decimi di watt × minuto, in uso e in standby. */
export interface Usage {
  active: number;
  idle: number;
}

export type Evaluation = { kind: 'empty' } | { kind: 'error'; field: DeviceField } | ({ kind: 'ok' } & Usage);

type Parse = (s: string) => number | null;

function inRange(text: string, parse: Parse, min: number, max: number): number | null {
  const v = parse(text);
  return v === null || v < min || v > max ? null : v;
}

function whole(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

export function evaluate(d: Device, parse: Parse): Evaluation {
  if (d.watts.trim() === '' && d.hours.trim() === '') return { kind: 'empty' };
  const watts = inRange(d.watts, parse, 0, MAX_WATTS);
  if (watts === null) return { kind: 'error', field: 'watts' };
  const hours = inRange(d.hours, parse, 0, 24);
  if (hours === null) return { kind: 'error', field: 'hours' };
  const days = whole(d.days, 1, 7);
  if (days === null) return { kind: 'error', field: 'days' };
  const standby = d.standby.trim() === '' ? 0 : inRange(d.standby, parse, 0, MAX_WATTS);
  if (standby === null) return { kind: 'error', field: 'standby' };
  const quantity = d.quantity.trim() === '' ? 1 : whole(d.quantity, 1, MAX_QUANTITY);
  if (quantity === null) return { kind: 'error', field: 'quantity' };
  const onMinutes = Math.round(hours * 60) * days;
  return {
    kind: 'ok',
    active: quantity * Math.round(watts * 10) * onMinutes,
    idle: quantity * Math.round(standby * 10) * (WEEK_MINUTES - onMinutes),
  };
}

/** Prezzo al kWh in milionesimi di euro; null se vuoto, negativo o fuori scala. */
export function parsePrice(text: string, parse: Parse): number | null {
  const v = inRange(text.replace('€', ''), parse, 0, MAX_PRICE);
  return v === null ? null : Math.round(v * 1_000_000);
}

export type Period = 'day' | 'month' | 'year';

/** Parte dell'anno di ogni periodo: frazione [numeratore, denominatore]. */
const PART: Record<Period, [number, number]> = { day: [1, 365], month: [1, 12], year: [1, 1] };

/** kWh nel periodo, da un'energia settimanale in decimi di watt × minuto. */
export function kwh(weekly: number, period: Period): number {
  const [num, den] = PART[period];
  // 1 kWh = 600 000 decimi di watt × minuto; anno = 365/7 settimane
  return (weekly * 365 * num) / (7 * 600_000 * den);
}

/** Costo nel periodo in centesimi interi (metà per eccesso), senza virgola mobile. */
export function costCents(weekly: number, microPerKwh: number, period: Period): number {
  const [num, den] = PART[period];
  const n = BigInt(weekly) * BigInt(microPerKwh) * BigInt(365 * num);
  // 1 centesimo = 10 000 milionesimi di euro
  const d = BigInt(7 * 600_000 * den) * 10_000n;
  return Number((n * 2n + d) / (d * 2n));
}

/** Centesimi → «1.234,50» / «1,234.50». */
export function formatCents(cents: number, lang: 'it' | 'en'): string {
  const s = String(cents).padStart(3, '0');
  const int = s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ',');
  return int + (lang === 'it' ? ',' : '.') + s.slice(-2);
}

/** Riga compatta per il link condivisibile e viceversa (null se non è una riga valida). */
export function encodeDevice(d: Device): string {
  return JSON.stringify([d.name, d.watts, d.hours, d.days, d.standby, d.quantity]);
}

export function decodeDevice(text: string): Device | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(v) || v.length !== 6 || !v.every((x) => typeof x === 'string' && x.length <= 60)) return null;
  const [name, watts, hours, days, standby, quantity] = v as string[];
  return { name, watts, hours, days, standby, quantity };
}
