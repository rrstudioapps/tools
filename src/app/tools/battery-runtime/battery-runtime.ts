// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export type CapacityUnit = 'mah' | 'wh';
export type LoadUnit = 'w' | 'ma';

export const LIMITS = { capacity: 10_000_000, voltage: 1000, load: 1_000_000 } as const;

/** Soglie IATA per le batterie agli ioni di litio dei passeggeri (Wh). */
export const FLIGHT_FREE_WH = 100;
export const FLIGHT_MAX_WH = 160;

export type FlightClass = 'free' | 'approval' | 'forbidden';

/** Toglie il rumore della virgola mobile (10000 × 3,7 / 1000 → 37). */
const clean = (n: number) => Number(n.toPrecision(12));
const within = (n: number, max: number) => n > 0 && n <= max;
const percent = (n: number) => n >= 1 && n <= 100;

export interface Capacity {
  wh: number;
  mah: number;
}

export function capacity(value: number, unit: CapacityUnit, voltage: number): Capacity | null {
  if (!within(value, LIMITS.capacity) || !within(voltage, LIMITS.voltage)) return null;
  return unit === 'mah' ? { mah: value, wh: clean((value * voltage) / 1000) } : { wh: value, mah: clean((value * 1000) / voltage) };
}

export function flightClass(wh: number): FlightClass {
  return wh <= FLIGHT_FREE_WH ? 'free' : wh <= FLIGHT_MAX_WH ? 'approval' : 'forbidden';
}

/** mAh che corrispondono a 100 Wh a questa tensione. */
export function flightLimitMah(voltage: number): number {
  return Math.floor(clean((FLIGHT_FREE_WH * 1000) / voltage));
}

export interface Runtime {
  hours: number;
  /** Potenza assorbita dal dispositivo, in watt. */
  watts: number;
  /** Energia che arriva davvero al carico, in Wh. */
  usedWh: number;
}

/**
 * Durata di un carico. La corrente in mA è riferita alla tensione della batteria.
 * efficiency e usable in percentuale.
 */
export function runtime(wh: number, voltage: number, load: number, unit: LoadUnit, efficiency: number, usable: number): Runtime | null {
  if (!(wh > 0) || !within(load, LIMITS.load) || !percent(efficiency) || !percent(usable)) return null;
  const watts = unit === 'w' ? load : clean((load * voltage) / 1000);
  const usedWh = clean((wh * efficiency * usable) / 10_000);
  return { hours: usedWh / watts, watts, usedWh };
}

export interface Recharges {
  /** Ricariche complete (anche frazionarie). */
  charges: number;
  /** Energia consegnata al dispositivo, in Wh. */
  usedWh: number;
  /** La stessa energia in mAh alla tensione della batteria del dispositivo. */
  deviceMah: number;
}

export function recharges(wh: number, deviceMah: number, deviceVoltage: number, efficiency: number): Recharges | null {
  const device = capacity(deviceMah, 'mah', deviceVoltage);
  if (!(wh > 0) || !device || !percent(efficiency)) return null;
  const usedWh = clean((wh * efficiency) / 100);
  return { charges: usedWh / device.wh, usedWh, deviceMah: (usedWh * 1000) / deviceVoltage };
}

export interface Duration {
  days: number;
  hours: number;
  minutes: number;
}

/** Ore decimali → giorni (solo da 48 ore in su), ore e minuti arrotondati. */
export function splitHours(value: number): Duration {
  const total = Math.round(value * 60);
  const days = total >= 48 * 60 ? Math.floor(total / 1440) : 0;
  const rest = total - days * 1440;
  return { days, hours: Math.floor(rest / 60), minutes: rest % 60 };
}
