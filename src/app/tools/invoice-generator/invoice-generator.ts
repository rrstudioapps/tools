// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';

/** Logica pura del generatore di fattura, preventivo e ricevuta: tutti gli importi sono in centesimi interi. */

export type DocType = 'invoice' | 'quote' | 'receipt';
export type DiscountMode = 'percent' | 'amount';
export type Currency = 'EUR' | 'USD' | 'GBP' | 'CHF';
export type Lang = 'it' | 'en';

export const DOC_TYPES: readonly DocType[] = ['invoice', 'quote', 'receipt'];
export const CURRENCIES: readonly Currency[] = ['EUR', 'USD', 'GBP', 'CHF'];

/** Limiti: tengono ogni somma sotto i 2^53 centesimi anche con 60 righe e IVA al 100%. */
export const MAX_LINES = 60;
export const MAX_QTY_MILLI = 10_000_000; // 10.000 unità
export const MAX_PRICE_CENTS = 1_000_000_000; // 10.000.000,00
export const MAX_DESC = 500;
/** Bollo di 2 euro sui documenti esenti oltre 77,47 euro. */
export const STAMP_CENTS = 200;

export interface Party {
  name: string;
  address: string;
  vat: string;
  taxCode: string;
}

/** Riga come digitata dall'utente. */
export interface LineInput {
  desc: string;
  qty: string;
  price: string;
  /** Vuota = IVA di default. */
  vat: string;
}

export interface InvoiceInput {
  type: DocType;
  number: string;
  date: string;
  due: string;
  issuer: Party;
  customer: Party;
  lines: LineInput[];
  discountMode: DiscountMode;
  discount: string;
  stamp: boolean;
  withholding: boolean;
  withholdingRate: string;
  notes: string;
  iban: string;
  currency: Currency;
  defaultVat: string;
}

/** Riga convalidata: quantità in millesimi, prezzo in centesimi, IVA in centesimi di punto percentuale. */
export interface CalcLine {
  desc: string;
  qtyMilli: number;
  priceCents: number;
  vatBp: number;
}

export type ErrorCode =
  | 'desc' | 'qty' | 'price' | 'vat' | 'defaultVat' | 'discount' | 'discountTooBig' | 'withholdingRate' | 'noLines' | 'tooMany';

export interface DocError {
  code: ErrorCode;
  /** Indice della riga (da 0) per gli errori di riga. */
  line?: number;
}

export interface VatGroup {
  rateBp: number;
  taxableCents: number;
  vatCents: number;
}

export interface Totals {
  /** Importo di ogni riga prima dello sconto. */
  lineNets: number[];
  /** Imponibile di ogni riga dopo la quota di sconto. */
  lineTaxables: number[];
  subtotalCents: number;
  discountCents: number;
  taxableCents: number;
  vatGroups: VatGroup[];
  vatCents: number;
  stampCents: number;
  totalCents: number;
  withholdingCents: number;
  payableCents: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Aritmetica intera

/** a·b/d arrotondato per eccesso da 0,5 (solo valori non negativi), con prodotto esatto anche oltre 2^53. */
export function mulDiv(a: number, b: number, d: number): number {
  const den = BigInt(d);
  return Number((BigInt(a) * BigInt(b) * 2n + den) / (2n * den));
}

/**
 * Divide `total` in parti proporzionali ai `weights` (metodo del resto maggiore): la somma delle parti è sempre
 * esattamente `total`. A parità di resto prevale la riga con l'indice più basso. Pesi tutti zero: parti a zero.
 */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const parts = weights.map((w) => Number((BigInt(total) * BigInt(w)) / BigInt(sum)));
  const rem = weights.map((w, i) => ({ i, r: Number((BigInt(total) * BigInt(w)) % BigInt(sum)) }));
  let left = total - parts.reduce((a, b) => a + b, 0);
  rem.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of rem) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}

// ---------------------------------------------------------------------------------------------------------------
// Lettura dei campi

/** Numero non negativo con al massimo `decimals` decimali, in unità intere di 10^-decimals; null se non valido. */
function parseScaled(text: string, decimals: number, lang: Lang): number | null {
  const n = parseDecimal(text, lang);
  if (n === null || n < 0 || /[eE]/.test(text)) return null;
  const f = 10 ** decimals;
  const scaled = Math.round(n * f);
  if (Math.abs(n * f - scaled) > 1e-6) return null;
  return scaled;
}

export function parseMoney(text: string, lang: Lang): number | null {
  const v = parseScaled(text, 2, lang);
  return v !== null && v <= MAX_PRICE_CENTS ? v : null;
}

export function parseQuantity(text: string, lang: Lang): number | null {
  const v = parseScaled(text, 3, lang);
  return v !== null && v > 0 && v <= MAX_QTY_MILLI ? v : null;
}

/** Percentuale da 0 a 100 con al massimo due decimali → centesimi di punto (1.000 = 10%). */
export function parsePercentBp(text: string, lang: Lang): number | null {
  const v = parseScaled(text, 2, lang);
  return v !== null && v <= 10_000 ? v : null;
}

function isBlankLine(l: LineInput): boolean {
  return l.desc.trim() === '' && l.qty.trim() === '' && l.price.trim() === '' && l.vat.trim() === '';
}

export type DocResult = { ok: true; lines: CalcLine[]; totals: Totals } | { ok: false; errors: DocError[] };

/** Legge le righe (le righe completamente vuote sono ignorate) e calcola i totali. */
export function computeDocument(input: InvoiceInput, lang: Lang): DocResult {
  const errors: DocError[] = [];
  const defaultVat = input.defaultVat.trim() === '' ? 2200 : parsePercentBp(input.defaultVat, lang);
  if (defaultVat === null) errors.push({ code: 'defaultVat' });
  const lines: CalcLine[] = [];
  const used = input.lines.map((l, i) => ({ l, i })).filter(({ l }) => !isBlankLine(l));
  if (used.length > MAX_LINES) errors.push({ code: 'tooMany' });
  for (const { l, i } of used) {
    const desc = l.desc.trim();
    const qtyMilli = parseQuantity(l.qty, lang);
    const priceCents = parseMoney(l.price, lang);
    const vatBp = l.vat.trim() === '' ? defaultVat : parsePercentBp(l.vat, lang);
    if (desc === '' || desc.length > MAX_DESC) errors.push({ code: 'desc', line: i });
    if (qtyMilli === null) errors.push({ code: 'qty', line: i });
    if (priceCents === null) errors.push({ code: 'price', line: i });
    if (vatBp === null && l.vat.trim() !== '') errors.push({ code: 'vat', line: i });
    if (desc !== '' && qtyMilli !== null && priceCents !== null && vatBp !== null) {
      lines.push({ desc, qtyMilli, priceCents, vatBp });
    }
  }
  if (used.length === 0) errors.push({ code: 'noLines' });

  let discountValue = 0;
  if (input.discount.trim() !== '') {
    const v = input.discountMode === 'percent' ? parsePercentBp(input.discount, lang) : parseMoney(input.discount, lang);
    if (v === null) errors.push({ code: 'discount' });
    else discountValue = v;
  }
  let withholdingBp = 0;
  if (input.withholding) {
    const v = parsePercentBp(input.withholdingRate, lang);
    if (v === null) errors.push({ code: 'withholdingRate' });
    else withholdingBp = v;
  }
  if (errors.length > 0) return { ok: false, errors };

  const totals = computeTotals(lines, { mode: input.discountMode, value: discountValue }, input.stamp, withholdingBp);
  if (totals === null) return { ok: false, errors: [{ code: 'discountTooBig' }] };
  return { ok: true, lines, totals };
}

/**
 * Totali: lo sconto (percentuale sul subtotale o importo fisso) è ripartito sulle righe col resto maggiore,
 * l'IVA è calcolata una sola volta per aliquota sull'imponibile del gruppo (e non riga per riga),
 * il bollo non è soggetto a IVA, la ritenuta si applica all'imponibile. null se lo sconto supera il subtotale.
 */
export function computeTotals(
  lines: CalcLine[],
  discount: { mode: DiscountMode; value: number },
  stamp: boolean,
  withholdingBp: number,
): Totals | null {
  const lineNets = lines.map((l) => mulDiv(l.priceCents, l.qtyMilli, 1000));
  const subtotalCents = lineNets.reduce((a, b) => a + b, 0);
  const discountCents = discount.mode === 'percent' ? mulDiv(subtotalCents, discount.value, 10_000) : discount.value;
  if (discountCents > subtotalCents) return null;
  const shares = allocate(discountCents, lineNets);
  const lineTaxables = lineNets.map((n, i) => n - shares[i]);
  const groups = new Map<number, number>();
  lines.forEach((l, i) => groups.set(l.vatBp, (groups.get(l.vatBp) ?? 0) + lineTaxables[i]));
  const vatGroups: VatGroup[] = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rateBp, taxableCents]) => ({ rateBp, taxableCents, vatCents: mulDiv(taxableCents, rateBp, 10_000) }));
  const taxableCents = subtotalCents - discountCents;
  const vatCents = vatGroups.reduce((a, g) => a + g.vatCents, 0);
  const stampCents = stamp ? STAMP_CENTS : 0;
  const totalCents = taxableCents + vatCents + stampCents;
  const withholdingCents = mulDiv(taxableCents, withholdingBp, 10_000);
  return {
    lineNets, lineTaxables, subtotalCents, discountCents, taxableCents, vatGroups, vatCents, stampCents,
    totalCents, withholdingCents, payableCents: totalCents - withholdingCents,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Formattazione

/** Importo con simbolo di valuta secondo la lingua (spazi non separabili inclusi). */
export function formatMoney(cents: number, currency: Currency, lang: Lang): string {
  // «always»: in italiano i numeri a quattro cifre di solito non hanno il punto, ma in un documento contabile sì
  // (i tipi della libreria TypeScript in uso ammettono solo boolean, da qui la conversione)
  const useGrouping = 'always' as unknown as boolean;
  return new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en-GB', { style: 'currency', currency, useGrouping }).format(cents / 100);
}

/** Percentuale da centesimi di punto: 2200 → «22%», 550 → «5,5%». */
export function formatPercent(bp: number, lang: Lang): string {
  return `${(bp / 100).toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { maximumFractionDigits: 2 })}%`;
}

export function formatQuantity(milli: number, lang: Lang): string {
  return (milli / 1000).toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { maximumFractionDigits: 3 });
}

/** aaaa-mm-gg → gg/mm/aaaa; qualunque altro testo resta com'è. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso.trim();
}

/** IBAN a gruppi di quattro in maiuscolo; se contiene caratteri strani resta com'è (ripulito dagli spazi doppi). */
export function formatIban(text: string): string {
  const t = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9]+$/.test(t)) return text.trim().replace(/\s+/g, ' ');
  return t.toUpperCase().replace(/(.{4})/g, '$1 ').trim();
}
