// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// QR per bonifico SEPA secondo EPC069-12 (versioni 001 e 002): validazione e testo del codice.
import { parseDecimal } from '../../shared/decimal';
import { analyzeIban } from '../iban-partita-iva/iban';

export const EPC_VERSIONS = ['002', '001'] as const;
export type EpcVersion = (typeof EPC_VERSIONS)[number];

export const MAX_NAME = 70;
export const MAX_TEXT = 140;
export const MAX_BYTES = 331;
const MAX_CENTS = 99_999_999_999;

/** Paesi dello Spazio economico europeo: fuori da qui il BIC è obbligatorio anche nella versione 002. */
const EEA = new Set(
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE'.split(
    ' ',
  ),
);

export interface TransferInput {
  version: EpcVersion;
  name: string;
  iban: string;
  bic: string;
  amount: string;
  purpose: string;
  text: string;
}

export type TransferError =
  | 'name'
  | 'nameLong'
  | 'iban'
  | 'ibanSepa'
  | 'bic'
  | 'bicV1'
  | 'bicExtra'
  | 'amount'
  | 'purpose'
  | 'textLong'
  | 'tooBig';

export type TransferResult =
  | { ok: true; payload: string; bytes: number; cents: number | null }
  | { ok: false; errors: TransferError[] };

/** Importo in centesimi: null se vuoto (lo sceglie chi paga), undefined se non valido. */
export function parseAmount(input: string, lang: 'it' | 'en'): number | null | undefined {
  if (!input.trim()) return null;
  const n = parseDecimal(input.replace(/€|EUR/gi, ''), lang);
  if (n === null || input.includes('%') || Number(n.toFixed(2)) !== n) return undefined;
  const cents = Math.round(n * 100);
  return cents >= 1 && cents <= MAX_CENTS ? cents : undefined;
}

/** «EUR1», «EUR12.50»: punto decimale e niente decimali per le cifre tonde, come nell'esempio della specifica. */
export function epcAmount(cents: number): string {
  const rest = cents % 100;
  return `EUR${Math.floor(cents / 100)}${rest ? '.' + String(rest).padStart(2, '0') : ''}`;
}

/** Una riga sola: a capo, tabulazioni e altri caratteri di controllo diventano spazi. */
// eslint-disable-next-line no-control-regex
const oneLine = (s: string): string => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
const length = (s: string): number => [...s].length;

export function buildTransfer(input: TransferInput, lang: 'it' | 'en'): TransferResult {
  const errors: TransferError[] = [];
  const name = oneLine(input.name);
  if (!name) errors.push('name');
  else if (length(name) > MAX_NAME) errors.push('nameLong');

  const iban = analyzeIban(input.iban);
  if (!iban.valid) errors.push('iban');
  else if (!iban.sepa) errors.push('ibanSepa');

  const bic = input.bic.replace(/\s+/g, '').toUpperCase();
  if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) errors.push('bic');
  else if (!bic && input.version === '001') errors.push('bicV1');
  else if (!bic && iban.valid && iban.sepa && !EEA.has(iban.country!)) errors.push('bicExtra');

  const cents = parseAmount(input.amount, lang);
  if (cents === undefined) errors.push('amount');

  const purpose = input.purpose.trim().toUpperCase();
  if (purpose && !/^[A-Z0-9]{1,4}$/.test(purpose)) errors.push('purpose');

  const text = oneLine(input.text);
  if (length(text) > MAX_TEXT) errors.push('textLong');

  if (errors.length || cents === undefined) return { ok: false, errors };

  // righe: etichetta, versione, UTF-8, SCT, BIC, nome, IBAN, importo, scopo, riferimento strutturato, causale
  const lines = [
    'BCD',
    input.version,
    '1',
    'SCT',
    bic,
    name,
    iban.iban,
    cents === null ? '' : epcAmount(cents),
    purpose,
    '',
    text,
  ];
  while (lines[lines.length - 1] === '') lines.pop();
  const payload = lines.join('\n');
  const bytes = new TextEncoder().encode(payload).length;
  return bytes > MAX_BYTES
    ? { ok: false, errors: ['tooBig'] }
    : { ok: true, payload, bytes, cents };
}
