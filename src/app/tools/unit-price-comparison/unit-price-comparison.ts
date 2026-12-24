// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Confronto del prezzo al kg, al litro o al pezzo: soldi in centesimi interi, quantità in millesimi interi.

export type Unit = 'g' | 'hg' | 'kg' | 'ml' | 'cl' | 'l' | 'pz';
export type Family = 'mass' | 'volume' | 'count';
export type OfferKind = 'none' | 'nxm' | 'percent' | 'second';

export const UNITS: readonly Unit[] = ['g', 'hg', 'kg', 'ml', 'cl', 'l', 'pz'];
export const OFFERS: readonly OfferKind[] = ['none', 'nxm', 'percent', 'second'];
export const MAX_ROWS = 12;

/** Famiglia dell'unità e moltiplicatore verso la base (g, ml o pezzi). */
const UNIT_INFO: Record<Unit, { family: Family; factor: number }> = {
  g: { family: 'mass', factor: 1 },
  hg: { family: 'mass', factor: 100 },
  kg: { family: 'mass', factor: 1000 },
  ml: { family: 'volume', factor: 1 },
  cl: { family: 'volume', factor: 10 },
  l: { family: 'volume', factor: 1000 },
  pz: { family: 'count', factor: 1 },
};

export interface Offer {
  name: string;
  price: string;
  quantity: string;
  unit: Unit;
  /** Pezzi nella confezione multipla (6 bottiglie da 1,5 l); vuoto = 1. */
  packs: string;
  offer: OfferKind;
  /** NxM: N presi; percentuale o seconda confezione: lo sconto. */
  a: string;
  /** NxM: M pagati. */
  b: string;
}

export const emptyOffer = (unit: Unit = 'g'): Offer => ({ name: '', price: '', quantity: '', unit, packs: '', offer: 'none', a: '', b: '' });

export type OfferField = 'price' | 'quantity' | 'packs' | 'a' | 'b';

export interface Deal {
  family: Family;
  /** Quanto si paga alla cassa per ottenere il prezzo calcolato. */
  cents: number;
  /** Confezioni da comprare (più di una con 3x2 o seconda scontata). */
  items: number;
  /** Quantità totale in millesimi di g, ml o pezzo. */
  milli: number;
}

export type Evaluation = { kind: 'empty' } | { kind: 'error'; field: OfferField } | ({ kind: 'ok' } & Deal);

type Parse = (s: string) => number | null;

/** Valore positivo con al massimo `decimals` decimali, come intero scalato; null se non valido. */
function scaled(text: string, parse: Parse, decimals: number, max: number): number | null {
  const v = parse(text);
  if (v === null || v <= 0 || v > max) return null;
  const x = v * 10 ** decimals;
  return Math.abs(x - Math.round(x)) < 1e-6 ? Math.round(x) : null;
}

const whole = (text: string, min: number, max: number): number | null => {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

/** Prezzo scontato di `percentBp` centesimi di punto percentuale, arrotondato al centesimo (metà per eccesso). */
const discounted = (cents: number, percentBp: number): number => Math.floor((cents * (10_000 - percentBp) + 5000) / 10_000);

export function evaluate(o: Offer, parse: Parse): Evaluation {
  if (o.price.trim() === '' && o.quantity.trim() === '') return { kind: 'empty' };
  const price = scaled(o.price.replace('€', ''), parse, 2, 1_000_000);
  if (price === null) return { kind: 'error', field: 'price' };
  const quantity = scaled(o.quantity, parse, 3, 1_000_000);
  if (quantity === null) return { kind: 'error', field: 'quantity' };
  const packs = o.packs.trim() === '' ? 1 : whole(o.packs, 1, 1000);
  if (packs === null) return { kind: 'error', field: 'packs' };
  const info = UNIT_INFO[o.unit];
  const one = quantity * info.factor * packs;
  let cents = price;
  let items = 1;
  if (o.offer === 'nxm') {
    const take = whole(o.a, 2, 100);
    if (take === null) return { kind: 'error', field: 'a' };
    const pay = whole(o.b, 1, take - 1);
    if (pay === null) return { kind: 'error', field: 'b' };
    cents = price * pay;
    items = take;
  } else if (o.offer === 'percent' || o.offer === 'second') {
    const bp = scaled(o.a.replace('%', ''), parse, 2, 100);
    // il 100% ha senso solo sulla seconda confezione (in omaggio)
    if (bp === null || (o.offer === 'percent' && bp === 10_000)) return { kind: 'error', field: 'a' };
    if (o.offer === 'percent') cents = discounted(price, bp);
    else {
      cents = price + discounted(price, bp);
      items = 2;
    }
    if (cents === 0) return { kind: 'error', field: 'a' };
  }
  return { kind: 'ok', family: info.family, cents, items, milli: one * items };
}

/** −1 se `x` costa meno di `y` per unità, 0 se uguale, 1 se di più (senza virgola mobile). */
export function compareUnitPrice(x: Deal, y: Deal): number {
  const l = BigInt(x.cents) * BigInt(y.milli);
  const r = BigInt(y.cents) * BigInt(x.milli);
  return l < r ? -1 : l > r ? 1 : 0;
}

/** Prezzo in euro per kg, litro o pezzo (solo per la visualizzazione). */
export function unitPrice(d: Deal): number {
  const perBase = d.family === 'count' ? 1000 : 1_000_000;
  return (d.cents * perBase) / (d.milli * 100);
}

export interface Ranked {
  /** Indice dell'offerta nell'elenco di partenza. */
  index: number;
  deal: Deal;
  unit: number;
  best: boolean;
  /** Quanto costa in più, per unità, rispetto alla più conveniente (%). */
  extraPercent: number;
  /** Centesimi risparmiati comprando la stessa quantità al prezzo unitario migliore. */
  extraCents: number;
}

export interface FamilyRanking {
  family: Family;
  /** Dalla più conveniente alla più cara. */
  offers: Ranked[];
  /** Risparmio della migliore rispetto alla più cara (%). */
  maxSaving: number;
}

/** Confronta fra loro solo le offerte della stessa famiglia (peso, volume o pezzi). */
export function rank(results: readonly Evaluation[]): FamilyRanking[] {
  const out: FamilyRanking[] = [];
  for (const family of ['mass', 'volume', 'count'] as const) {
    const deals = results.flatMap((r, index) => (r.kind === 'ok' && r.family === family ? [{ index, deal: r as Deal }] : []));
    if (deals.length === 0) continue;
    deals.sort((x, y) => compareUnitPrice(x.deal, y.deal));
    const best = deals[0].deal;
    const low = unitPrice(best);
    const offers = deals.map(({ index, deal }) => ({
      index,
      deal,
      unit: unitPrice(deal),
      best: compareUnitPrice(deal, best) === 0,
      extraPercent: (unitPrice(deal) / low - 1) * 100,
      extraCents: deal.cents - Math.round((best.cents * deal.milli) / best.milli),
    }));
    out.push({ family, offers, maxSaving: (1 - low / offers[offers.length - 1].unit) * 100 });
  }
  return out;
}

/** Centesimi → «1.234,50» / «1,234.50». */
export function formatCents(cents: number, lang: 'it' | 'en'): string {
  const s = String(cents).padStart(3, '0');
  const int = s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ',');
  return int + (lang === 'it' ? ',' : '.') + s.slice(-2);
}

/** Prezzo unitario: 3 decimali (4 sotto 1 €), senza gli zeri oltre il secondo. */
export function formatUnitPrice(euros: number, lang: 'it' | 'en'): string {
  const [int, frac] = euros.toFixed(euros < 1 ? 4 : 3).split('.');
  const dec = frac.replace(/0+$/, '').padEnd(2, '0');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ',') + (lang === 'it' ? ',' : '.') + dec;
}

/** Riga compatta per il link condivisibile e viceversa (null se non è una riga valida). */
export function encodeOffer(o: Offer): string {
  return JSON.stringify([o.name, o.price, o.quantity, o.unit, o.packs, o.offer, o.a, o.b]);
}

export function decodeOffer(text: string): Offer | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(v) || v.length !== 8 || !v.every((x) => typeof x === 'string' && x.length <= 60)) return null;
  const [name, price, quantity, unit, packs, offer, a, b] = v as string[];
  if (!(UNITS as readonly string[]).includes(unit) || !(OFFERS as readonly string[]).includes(offer)) return null;
  return { name, price, quantity, unit: unit as Unit, packs, offer: offer as OfferKind, a, b };
}
