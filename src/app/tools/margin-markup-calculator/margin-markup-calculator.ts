// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { toItalianSeparators } from '../../shared/decimal';

/**
 * Margine, ricarico e prezzo di vendita. Tutti gli importi sono interi in CENTESIMI e le percentuali in PUNTI BASE
 * (centesimi di punto percentuale: 25% = 2500): nessun errore di virgola mobile. Arrotondamenti al centesimo
 * "mezzo in su", salvo dove indicato (sconto massimo e punto di pareggio arrotondano in modo prudente).
 *
 * - Margine = utile / prezzo di vendita (senza IVA). Ricarico = utile / costo.
 * - Il costo e il prezzo "netto" sono sempre senza IVA; l'IVA serve solo a mostrare il prezzo ivato.
 */

/** Importo massimo ammesso (100 milioni di euro): tiene i prodotti intermedi sotto 2^53. */
export const MAX_CENTS = 100_000_000_00;
/** Percentuale massima digitabile (1000%, in punti base). */
export const MAX_BP = 100_000;
export const VAT_RATES_BP = [2200, 1000, 500, 400] as const;
/** Margini della tabella degli scenari (punti base). */
export const SCENARIO_MARGINS_BP = [1000, 2000, 3000, 4000, 5000, 6000] as const;

/** Quali due valori si conoscono. */
export type Known = 'cost-price' | 'cost-margin' | 'cost-markup' | 'price-margin' | 'price-markup';
export const KNOWN_PAIRS: readonly Known[] = ['cost-price', 'cost-margin', 'cost-markup', 'price-margin', 'price-markup'];

/** Divisione intera arrotondata "mezzo in su" (lontano da zero per i negativi). */
export function roundDiv(n: number, d: number): number {
  if (n < 0) return -roundDiv(-n, d);
  return Math.floor((2 * n + d) / (2 * d));
}

/** Divisione intera arrotondata per eccesso (solo numeri non negativi). */
export function ceilDiv(n: number, d: number): number {
  return Math.ceil(n / d);
}

/** Percentuale (punti base) di un importo in centesimi, arrotondata al centesimo. */
export function percentOf(cents: number, bp: number): number {
  return roundDiv(cents * bp, 10000);
}

// ---- Lettura e formattazione dei numeri digitati ----

/** Importo digitato → centesimi ("1.234,56", "1234.56", "€ 12"); null se non valido, negativo o oltre MAX_CENTS. */
export function parseMoney(input: string, lang: 'it' | 'en' = 'it'): number | null {
  const v = toItalianSeparators(input, lang).replace(/[€\s ]/g, '');
  if (!v || !/^[\d.,]+$/.test(v)) return null;
  const lastComma = v.lastIndexOf(',');
  const lastDot = v.lastIndexOf('.');
  let intPart: string;
  let frac = '';
  if (lastComma >= 0 && lastDot >= 0) {
    const dec = Math.max(lastComma, lastDot);
    if (v.split(v[dec]).length !== 2) return null;
    intPart = v.slice(0, dec).replace(/[.,]/g, '');
    frac = v.slice(dec + 1);
  } else if (lastComma >= 0) {
    if (v.indexOf(',') !== lastComma) return null;
    intPart = v.slice(0, lastComma);
    frac = v.slice(lastComma + 1);
  } else if (lastDot >= 0) {
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(v)) intPart = v.replace(/\./g, '');
    else if (v.indexOf('.') === lastDot) {
      intPart = v.slice(0, lastDot);
      frac = v.slice(lastDot + 1);
    } else return null;
  } else {
    intPart = v;
  }
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(frac) || (intPart === '' && frac === '')) return null;
  const cents = Number(intPart || '0') * 100 + Number((frac + '00').slice(0, 2));
  const rounded = frac.length > 2 && frac.charCodeAt(2) >= 53 ? cents + 1 : cents;
  return Number.isSafeInteger(rounded) && rounded <= MAX_CENTS ? rounded : null;
}

/** Percentuale digitata ("25", "12,5", "12.5%") → punti base; null se non valida o oltre `maxBp`. Oltre due decimali arrotonda. */
export function parseBp(input: string, maxBp = MAX_BP): number | null {
  const v = input.replace(/[%\s]/g, '');
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(v);
  if (!m) return null;
  const frac = m[2] ?? '';
  const bp = Number(m[1]) * 100 + Number((frac + '00').slice(0, 2)) + (frac.length > 2 && frac.charCodeAt(2) >= 53 ? 1 : 0);
  return Number.isSafeInteger(bp) && bp <= maxBp ? bp : null;
}

/** Centesimi → "1.234,56" (it) o "1,234.56" (en). */
export function formatMoney(cents: number, locale = 'it-IT'): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const it = locale.startsWith('it');
  const grouped = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, it ? '.' : ',');
  return `${sign}${grouped}${it ? ',' : '.'}${String(abs % 100).padStart(2, '0')}`;
}

/** Punti base → "12,5%" (al massimo due decimali, senza zeri finali). */
export function formatBp(bp: number, locale = 'it-IT'): string {
  const v = bp / 100;
  let s = v.toFixed(2);
  if (s.endsWith('.00')) s = s.slice(0, -3);
  else if (s.endsWith('0')) s = s.slice(0, -1);
  return (locale.startsWith('it') ? s.replace('.', ',') : s) + '%';
}

// ---- Calcolo ----

export interface Pricing {
  cost: number;
  /** Prezzo di vendita senza IVA. */
  price: number;
  /** Utile = prezzo − costo (negativo se si vende in perdita). */
  profit: number;
  /** Margine sul prezzo, in punti base; null se il prezzo è 0. */
  marginBp: number | null;
  /** Ricarico sul costo, in punti base; null se il costo è 0. */
  markupBp: number | null;
}

export type PricingError = 'price-zero' | 'margin-100' | 'range';
export type PricingResult = { ok: true; value: Pricing } | { ok: false; error: PricingError };

/** Prezzo che dà il margine voluto sul costo: prezzo = costo / (1 − margine). Margine sotto il 100%. */
export function priceFromCostMargin(cost: number, marginBp: number): number {
  return roundDiv(cost * 10000, 10000 - marginBp);
}

/** Costruisce il risultato completo da costo e prezzo (margine e ricarico ricalcolati sui centesimi reali). */
export function fromCostPrice(cost: number, price: number): PricingResult {
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(price) || cost < 0 || price < 0) return { ok: false, error: 'range' };
  if (cost > MAX_CENTS || price > MAX_CENTS) return { ok: false, error: 'range' };
  const profit = price - cost;
  return {
    ok: true,
    value: {
      cost,
      price,
      profit,
      marginBp: price === 0 ? null : roundDiv(profit * 10000, price),
      markupBp: cost === 0 ? null : roundDiv(profit * 10000, cost),
    },
  };
}

/**
 * Dati due valori, calcola gli altri. `a` e `b` seguono l'ordine del nome della coppia
 * (cost-margin: a = costo in centesimi, b = margine in punti base).
 * Errori: prezzo 0 (margine e ricarico non definiti), margine 100% o più (prezzo infinito), importi fuori limite.
 */
export function computePricing(known: Known, a: number, b: number): PricingResult {
  if (![a, b].every((n) => Number.isSafeInteger(n) && n >= 0)) return { ok: false, error: 'range' };
  switch (known) {
    case 'cost-price':
      if (b === 0) return { ok: false, error: 'price-zero' };
      return fromCostPrice(a, b);
    case 'cost-margin': {
      if (b >= 10000) return { ok: false, error: 'margin-100' };
      if (a > MAX_CENTS || b > MAX_BP) return { ok: false, error: 'range' };
      return fromCostPrice(a, priceFromCostMargin(a, b));
    }
    case 'cost-markup': {
      if (a > MAX_CENTS || b > MAX_BP) return { ok: false, error: 'range' };
      return fromCostPrice(a, a + percentOf(a, b));
    }
    case 'price-margin': {
      if (b > 10000) return { ok: false, error: 'margin-100' };
      if (a > MAX_CENTS) return { ok: false, error: 'range' };
      return fromCostPrice(a - percentOf(a, b), a);
    }
    case 'price-markup': {
      if (a > MAX_CENTS || b > MAX_BP) return { ok: false, error: 'range' };
      return fromCostPrice(roundDiv(a * 10000, 10000 + b), a);
    }
  }
}

// ---- IVA ----

/** Prezzo senza IVA + IVA = prezzo ivato. */
export function grossFromNet(netCents: number, vatBp: number): number {
  return netCents + percentOf(netCents, vatBp);
}

/** Prezzo ivato → prezzo senza IVA. */
export function netFromGross(grossCents: number, vatBp: number): number {
  return roundDiv(grossCents * 10000, 10000 + vatBp);
}

// ---- Scenari, sconto massimo, pareggio ----

export interface Scenario {
  marginBp: number;
  price: number;
  profit: number;
  markupBp: number | null;
}

/** Prezzi e ricarichi per i margini 10-60% sullo stesso costo. */
export function scenarios(cost: number): Scenario[] {
  return SCENARIO_MARGINS_BP.map((marginBp) => {
    const price = priceFromCostMargin(cost, marginBp);
    // il ricarico si ricava dal margine esatto, non dal prezzo arrotondato al centesimo
    return { marginBp, price, profit: price - cost, markupBp: cost === 0 ? null : roundDiv(marginBp * 10000, 10000 - marginBp) };
  });
}

export interface MaxDiscount {
  /** Prezzo minimo che garantisce il margine obiettivo (arrotondato per eccesso al centesimo). */
  minPrice: number;
  /** Sconto massimo in centesimi (0 se il margine è già sotto l'obiettivo). */
  discount: number;
  /** Sconto massimo in punti base sul prezzo (arrotondato per difetto: non supera mai il margine obiettivo). */
  discountBp: number;
  /** Il prezzo attuale dà già meno del margine obiettivo: nessuno sconto possibile. */
  none: boolean;
}

/** Sconto massimo mantenendo almeno il margine obiettivo (sotto il 100%). null se i dati non permettono il calcolo. */
export function maxDiscount(cost: number, price: number, targetBp: number): MaxDiscount | null {
  if (targetBp >= 10000 || price <= 0 || cost < 0) return null;
  const minPrice = ceilDiv(cost * 10000, 10000 - targetBp);
  if (minPrice >= price) return { minPrice, discount: 0, discountBp: 0, none: true };
  const discount = price - minPrice;
  return { minPrice, discount, discountBp: Math.floor((discount * 10000) / price), none: false };
}

export interface BreakEven {
  /** Unità da vendere (arrotondate per eccesso) per coprire i costi fissi. */
  units: number;
  /** Incasso (senza IVA) a quel punto. */
  revenue: number;
  /** Margine di contribuzione per unità = prezzo − costo. */
  perUnit: number;
}

/** Punto di pareggio: costi fissi / (prezzo − costo). null se ogni unità venduta non guadagna (nessun pareggio possibile). */
export function breakEven(fixedCents: number, cost: number, price: number): BreakEven | null {
  const perUnit = price - cost;
  if (perUnit <= 0 || fixedCents < 0) return null;
  const units = ceilDiv(fixedCents, perUnit);
  return { units, revenue: units * price, perUnit };
}
