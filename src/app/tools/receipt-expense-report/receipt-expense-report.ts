// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica di ricevute e note spese: importi in centesimi interi, importo in lettere, totali e CSV.
import { formatDate, parseMoney, type Currency, type Lang } from '../invoice-generator/invoice-generator';
import { integerToWords } from '../numeri-in-lettere/numeri';

export type Mode = 'receipt' | 'expenses';
export const PAYMENTS = ['none', 'cash', 'transfer', 'card', 'other'] as const;
export type Payment = (typeof PAYMENTS)[number];
export const CATEGORIES = ['travel', 'km', 'meals', 'lodging', 'supplies', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const MAX_ROWS = 100;
export const MAX_SHORT = 200;
export const MAX_LONG = 1000;
/** 100.000 km in centesimi di km. */
const MAX_KM_HUNDREDTHS = 10_000_000;

export interface ReceiptInput {
  number: string;
  date: string;
  place: string;
  payer: string;
  payee: string;
  amount: string;
  reason: string;
  payment: Payment;
}

export interface ExpenseRow {
  date: string;
  category: Category;
  desc: string;
  /** Importo speso (non usato per i chilometri). */
  amount: string;
  /** Chilometri (solo categoria `km`). */
  km: string;
}

export interface ExpenseInput {
  title: string;
  person: string;
  number: string;
  date: string;
  rate: string;
  advance: string;
  rows: ExpenseRow[];
}

export type ReceiptError = 'payer' | 'payee' | 'amount';

/** Controlla la ricevuta: servono chi paga, chi riceve e un importo maggiore di zero. */
export function checkReceipt(r: ReceiptInput, lang: Lang): { cents: number | null; errors: ReceiptError[] } {
  const errors: ReceiptError[] = [];
  if (!r.payer.trim()) errors.push('payer');
  if (!r.payee.trim()) errors.push('payee');
  const cents = parseMoney(r.amount, lang);
  if (cents === null || cents <= 0) errors.push('amount');
  return { cents: cents !== null && cents > 0 ? cents : null, errors };
}

const EN_SMALL = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Intero da 0 a 999.999.999 in lettere inglesi (l'italiano viene da «numeri in lettere»). */
export function englishWords(n: number): string {
  if (n < 20) return EN_SMALL[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + EN_SMALL[n % 10] : '');
  if (n < 1000) return `${EN_SMALL[Math.floor(n / 100)]} hundred` + (n % 100 ? ' ' + englishWords(n % 100) : '');
  const [unit, name] = n < 1_000_000 ? [1000, 'thousand'] : [1_000_000, 'million'];
  return `${englishWords(Math.floor(n / unit))} ${name}` + (n % unit ? ' ' + englishWords(n % unit) : '');
}

const IT_CURRENCY: Record<Currency, string> = { EUR: 'euro', USD: 'dollari USA', GBP: 'sterline', CHF: 'franchi svizzeri' };
const EN_CURRENCY: Record<Currency, [string, string]> = {
  EUR: ['euro', 'euros'],
  USD: ['US dollar', 'US dollars'],
  GBP: ['pound sterling', 'pounds sterling'],
  CHF: ['Swiss franc', 'Swiss francs'],
};

/** Importo in lettere come si scrive sulle ricevute: «euro milleduecentotré/50». */
export function amountInWords(cents: number, currency: Currency, lang: Lang): string {
  const units = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  if (lang === 'it') return `${IT_CURRENCY[currency]} ${integerToWords(BigInt(units))}/${rest}`;
  return `${englishWords(units)} ${EN_CURRENCY[currency][units === 1 ? 0 : 1]} and ${rest}/100`;
}

/** Tariffa al km in decimillesimi (fino a quattro decimali, virgola o punto). */
export function parseRate(text: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,4}))?$/.exec(text.trim());
  if (!m) return null;
  const v = Number(m[1]) * 10_000 + Number((m[2] ?? '').padEnd(4, '0'));
  return v > 0 && v <= 1_000_000 ? v : null;
}

/** km × tariffa, arrotondato al centesimo (mezzo in su), solo con interi. */
export function mileageCents(kmHundredths: number, rateE4: number): number {
  return Math.floor((kmHundredths * rateE4 + 5000) / 10_000);
}

export interface ExpenseLine {
  /** Posizione nella lista digitata (per i messaggi). */
  index: number;
  date: string;
  category: Category;
  desc: string;
  kmHundredths: number | null;
  cents: number;
}

export interface ExpenseError {
  code: 'amount' | 'km' | 'rate' | 'advance' | 'tooMany';
  row?: number;
}

export interface ExpenseReport {
  lines: ExpenseLine[];
  byCategory: { category: Category; cents: number }[];
  totalCents: number;
  kmHundredths: number;
  rateE4: number | null;
  advanceCents: number;
  /** Positivo: da rimborsare. Negativo: anticipo da restituire. */
  balanceCents: number;
  errors: ExpenseError[];
}

const isBlank = (r: ExpenseRow) => [r.desc, r.category === 'km' ? r.km : r.amount].every((v) => v.trim() === '');

/** Calcola la nota spese; le righe vuote si saltano, quelle con errori restano fuori dai totali e sono segnalate. */
export function computeExpenses(input: ExpenseInput, lang: Lang): ExpenseReport {
  const errors: ExpenseError[] = [];
  const rateE4 = parseRate(input.rate);
  const lines: ExpenseLine[] = [];
  if (input.rows.length > MAX_ROWS) errors.push({ code: 'tooMany' });
  let needRate = false;
  input.rows.slice(0, MAX_ROWS).forEach((r, index) => {
    if (isBlank(r)) return;
    let kmHundredths: number | null = null;
    let cents: number;
    if (r.category === 'km') {
      needRate = true;
      kmHundredths = parseMoney(r.km, lang);
      if (kmHundredths === null || kmHundredths <= 0 || kmHundredths > MAX_KM_HUNDREDTHS) {
        errors.push({ code: 'km', row: index + 1 });
        return;
      }
      if (rateE4 === null) return;
      cents = mileageCents(kmHundredths, rateE4);
    } else {
      const amount = parseMoney(r.amount, lang);
      if (amount === null || amount <= 0) {
        errors.push({ code: 'amount', row: index + 1 });
        return;
      }
      cents = amount;
    }
    lines.push({ index, date: r.date, category: r.category, desc: r.desc.trim(), kmHundredths, cents });
  });
  if (needRate && rateE4 === null) errors.push({ code: 'rate' });
  const advance = input.advance.trim() === '' ? 0 : parseMoney(input.advance, lang);
  if (advance === null || advance < 0) errors.push({ code: 'advance' });
  const advanceCents = advance !== null && advance > 0 ? advance : 0;
  const totalCents = lines.reduce((s, l) => s + l.cents, 0);
  return {
    lines,
    byCategory: CATEGORIES.map((category) => ({ category, cents: lines.filter((l) => l.category === category).reduce((s, l) => s + l.cents, 0) })).filter(
      (c) => c.cents > 0,
    ),
    totalCents,
    kmHundredths: lines.reduce((s, l) => s + (l.kmHundredths ?? 0), 0),
    rateE4,
    advanceCents,
    balanceCents: totalCents - advanceCents,
    errors,
  };
}

/** Centesimi → «1234,50» (it) o «1234.50» (en), senza separatore delle migliaia: per il CSV. */
export function plainAmount(cents: number, lang: Lang): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}${lang === 'it' ? ',' : '.'}${String(abs % 100).padStart(2, '0')}`;
}

/** Chilometri: «12,5». */
export function formatKm(hundredths: number, lang: Lang): string {
  return plainAmount(hundredths, lang).replace(/[.,]?0+$/, '');
}

/** Tariffa: almeno due decimali, al massimo quattro. */
export function formatRate(rateE4: number, lang: Lang): string {
  const frac = String(rateE4 % 10_000).padStart(4, '0').replace(/0{1,2}$/, '');
  return `${Math.floor(rateE4 / 10_000)}${lang === 'it' ? ',' : '.'}${frac}`;
}

/** Cella CSV: virgolette quando servono; un testo che il foglio di calcolo leggerebbe come formula prende un apice. */
function cell(value: string, sep: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v)) v = `'${v}`;
  return v.includes(sep) || /["\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV con «;» e virgola decimale in italiano, «,» e punto in inglese; BOM per i fogli di calcolo. */
export function toCsv(rows: readonly (readonly string[])[], lang: Lang): string {
  const sep = lang === 'it' ? ';' : ',';
  return '\uFEFF' + rows.map((r) => r.map((v) => cell(v, sep)).join(sep)).join('\r\n') + '\r\n';
}

export interface ExpenseCsvLabels {
  header: readonly [string, string, string, string, string];
  categories: Record<Category, string>;
  total: string;
  advance: string;
  balance: string;
}

export function expensesCsv(report: ExpenseReport, labels: ExpenseCsvLabels, lang: Lang): string {
  const sum = (label: string, cents: number) => [label, '', '', '', plainAmount(cents, lang)];
  return toCsv(
    [
      labels.header,
      ...report.lines.map((l) => [
        formatDate(l.date),
        labels.categories[l.category],
        l.desc,
        l.kmHundredths === null ? '' : formatKm(l.kmHundredths, lang),
        plainAmount(l.cents, lang),
      ]),
      sum(labels.total, report.totalCents),
      ...(report.advanceCents ? [sum(labels.advance, report.advanceCents), sum(labels.balance, Math.abs(report.balanceCents))] : []),
    ],
    lang,
  );
}
