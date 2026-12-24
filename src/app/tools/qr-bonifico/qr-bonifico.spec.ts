// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { encodeQr } from '../qr-code/qr-encoder';
import {
  MAX_BYTES,
  buildTransfer,
  epcAmount,
  parseAmount,
  type TransferInput,
} from './qr-bonifico';

// Esempio della Croce Rossa di EPC069-12
const RED_CROSS: TransferInput = {
  version: '001',
  name: 'Red Cross',
  iban: 'BE72 0000 0000 1616',
  bic: 'BPOTBEB1',
  amount: '1',
  purpose: 'CHAR',
  text: 'Urgency fund',
};
const errorsOf = (patch: Partial<TransferInput>) => {
  const r = buildTransfer({ ...RED_CROSS, ...patch }, 'it');
  return r.ok ? [] : r.errors;
};
const payloadOf = (patch: Partial<TransferInput>) => {
  const r = buildTransfer({ ...RED_CROSS, ...patch }, 'it');
  return r.ok ? r.payload : '';
};

describe('qr-bonifico', () => {
  it('produce il testo dell’esempio della specifica', () => {
    expect(payloadOf({})).toBe(
      'BCD\n001\n1\nSCT\nBPOTBEB1\nRed Cross\nBE72000000001616\nEUR1\nCHAR\n\nUrgency fund',
    );
  });

  it('toglie le righe vuote in coda', () => {
    expect(payloadOf({ version: '002', bic: '', amount: '', purpose: '', text: '' })).toBe(
      'BCD\n002\n1\nSCT\n\nRed Cross\nBE72000000001616',
    );
  });

  it('legge e scrive l’importo', () => {
    expect(parseAmount('12,5', 'it')).toBe(1250);
    expect(parseAmount('1.234,56', 'it')).toBe(123456);
    expect(parseAmount('12.50', 'en')).toBe(1250);
    expect(parseAmount('€ 3', 'it')).toBe(300);
    expect(parseAmount('', 'it')).toBeNull();
    expect(parseAmount('999999999,99', 'it')).toBe(99999999999);
    for (const bad of ['0', '-1', '1,005', '1000000000', 'abc', '5%'])
      expect(parseAmount(bad, 'it')).toBeUndefined();
    expect(epcAmount(1)).toBe('EUR0.01');
    expect(epcAmount(1250)).toBe('EUR12.50');
  });

  it('controlla nome, IBAN, BIC, scopo e causale', () => {
    expect(errorsOf({ name: '  ' })).toEqual(['name']);
    expect(errorsOf({ name: 'a'.repeat(71) })).toEqual(['nameLong']);
    expect(errorsOf({ name: 'a'.repeat(70) })).toEqual([]);
    expect(errorsOf({ iban: 'BE73000000001616' })).toEqual(['iban']);
    expect(errorsOf({ bic: 'ABC' })).toEqual(['bic']);
    expect(errorsOf({ bic: '' })).toEqual(['bicV1']);
    expect(errorsOf({ version: '002', bic: '' })).toEqual([]);
    expect(errorsOf({ purpose: 'CHARS' })).toEqual(['purpose']);
    expect(errorsOf({ text: 'x'.repeat(141) })).toEqual(['textLong']);
  });

  it('richiede il BIC fuori dallo Spazio economico europeo e rifiuta i paesi non SEPA', () => {
    const swiss = 'CH93 0076 2011 6238 5295 7';
    expect(errorsOf({ version: '002', iban: swiss, bic: '' })).toEqual(['bicExtra']);
    expect(errorsOf({ version: '002', iban: swiss })).toEqual([]);
    // Turchia: IBAN valido ma fuori da SEPA
    expect(errorsOf({ iban: 'TR33 0006 1005 1978 6457 8413 26' })).toEqual(['ibanSepa']);
  });

  it('non lascia entrare righe in più dai campi di testo', () => {
    expect(payloadOf({ text: 'uno\ndue' }).split('\n')).toHaveLength(11);
    expect(payloadOf({ text: 'uno\ndue' }).endsWith('uno due')).toBe(true);
  });

  it('rispetta i 331 byte e sta in un QR di versione 13 al massimo', () => {
    expect(errorsOf({ name: 'è'.repeat(70), text: 'è'.repeat(140) })).toEqual(['tooBig']);
    const r = buildTransfer({ ...RED_CROSS, name: 'a'.repeat(70), text: 'è'.repeat(100) }, 'it');
    expect(r.ok && r.bytes <= MAX_BYTES).toBe(true);
    if (r.ok) expect(encodeQr(r.payload, { ecl: 'M' }).version).toBeLessThanOrEqual(13);
  });
});
