// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import {
  amountInWords, checkReceipt, computeExpenses, englishWords, expensesCsv, formatKm, formatRate, mileageCents, parseRate, toCsv,
  CATEGORIES, type Category, type ExpenseInput, type ExpenseRow, type ReceiptInput,
} from './receipt-expense-report';
import { buildExpensePdf, buildReceiptPdf, type ExpenseLabels, type ReceiptLabels } from './receipt-expense-report-pdf';

const row = (patch: Partial<ExpenseRow> = {}): ExpenseRow => ({ date: '2026-03-02', category: 'meals', desc: 'Pranzo', amount: '12,50', km: '', ...patch });
const report = (rows: ExpenseRow[], patch: Partial<ExpenseInput> = {}): ExpenseInput => ({
  title: 'Trasferta a Milano', person: 'Anna Verdi', number: '7', date: '2026-03-05', rate: '0,42', advance: '', rows, ...patch,
});
const receipt: ReceiptInput = {
  number: '12', date: '2026-03-02', place: 'Torino', payer: 'Mario Rossi', payee: 'Anna Verdi', amount: '1.234,56', reason: 'Lezioni di pianoforte', payment: 'cash',
};

async function pagesText(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs = (contents as unknown as { asArray?: () => unknown[] })?.asArray?.() ?? [contents];
    const raw = refs
      .map((r) => doc.context.lookup(r as never))
      .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
      .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
      .join('\n');
    return [...raw.matchAll(/<([0-9A-F]*)> Tj/g)]
      .map((m) => new TextDecoder('windows-1252').decode(new Uint8Array(m[1].match(/../g)?.map((h) => parseInt(h, 16)) ?? [])))
      .join('\n')
      .replace(/\u00a0/g, ' ');
  });
}

describe('importo in lettere', () => {
  it('italiano: forma delle ricevute', () => {
    expect(amountInWords(123456, 'EUR', 'it')).toBe('euro milleduecentotrentaquattro/56');
    expect(amountInWords(100, 'EUR', 'it')).toBe('euro uno/00');
    expect(amountInWords(5, 'CHF', 'it')).toBe('franchi svizzeri zero/05');
    expect(amountInWords(2300, 'EUR', 'it')).toBe('euro ventitré/00');
  });
  it('inglese: singolare, plurale, milioni', () => {
    expect(amountInWords(100, 'EUR', 'en')).toBe('one euro and 00/100');
    expect(amountInWords(123456, 'USD', 'en')).toBe('one thousand two hundred thirty-four US dollars and 56/100');
    expect(englishWords(0)).toBe('zero');
    expect(englishWords(1_000_015)).toBe('one million fifteen');
    expect(englishWords(10_000_000)).toBe('ten million');
  });
});

describe('ricevuta', () => {
  it('richiede le parti e un importo positivo', () => {
    expect(checkReceipt(receipt, 'it')).toEqual({ cents: 123456, errors: [] });
    expect(checkReceipt({ ...receipt, payer: ' ', payee: '', amount: '0' }, 'it')).toEqual({ cents: null, errors: ['payer', 'payee', 'amount'] });
    expect(checkReceipt({ ...receipt, amount: 'dieci' }, 'it').errors).toEqual(['amount']);
  });
});

describe('nota spese', () => {
  it('tariffa: fino a quattro decimali', () => {
    expect(parseRate('0,42')).toBe(4200);
    expect(parseRate('0.4235')).toBe(4235);
    expect(parseRate('1')).toBe(10000);
    for (const bad of ['', '0', '0,12345', '-1', '1000', 'x']) expect(parseRate(bad)).toBeNull();
    expect(formatRate(4200, 'it')).toBe('0,42');
    expect(formatRate(4235, 'en')).toBe('0.4235');
    expect(formatRate(10000, 'it')).toBe('1,00');
  });
  it('km × tariffa in centesimi interi, mezzo in su', () => {
    expect(mileageCents(1000, 4235)).toBe(424); // 10 km × 0,4235 = 4,235
    expect(mileageCents(100, 50)).toBe(1); // 0,005
    expect(mileageCents(100, 49)).toBe(0);
    expect(formatKm(1250, 'it')).toBe('12,5');
    expect(formatKm(10000, 'it')).toBe('100');
  });
  it('totali, anticipo e saldo; righe vuote ignorate', () => {
    const r = computeExpenses(report([row(), row({ category: 'km', desc: 'Andata', amount: '', km: '140' }), row({ desc: '', amount: '' })], { advance: '100' }), 'it');
    expect(r.errors).toEqual([]);
    expect(r.lines.map((l) => l.cents)).toEqual([1250, 5880]);
    expect([r.totalCents, r.advanceCents, r.balanceCents, r.kmHundredths]).toEqual([7130, 10000, -2870, 14000]);
    expect(r.byCategory).toEqual([{ category: 'km', cents: 5880 }, { category: 'meals', cents: 1250 }]);
  });
  it('somma di molti centesimi senza errori di virgola mobile', () => {
    const r = computeExpenses(report(Array.from({ length: 30 }, () => row({ amount: '0,10' }))), 'it');
    expect(r.totalCents).toBe(300);
  });
  it('errori con il numero di riga', () => {
    const r = computeExpenses(
      report([row({ amount: '' }), row({ category: 'km', km: '-3' }), row({ category: 'km', km: '10' })], { rate: '', advance: 'x' }),
      'it',
    );
    expect(r.errors).toEqual([{ code: 'amount', row: 1 }, { code: 'km', row: 2 }, { code: 'rate' }, { code: 'advance' }]);
    expect(r.lines).toEqual([]);
    expect(computeExpenses(report(Array.from({ length: 101 }, () => row())), 'it').errors).toEqual([{ code: 'tooMany' }]);
  });
  it('CSV: separatore per lingua, virgolette, niente formule', () => {
    expect(toCsv([['a;b', '=1+1', '-5,00', 'c"d']], 'it')).toBe('\uFEFF"a;b";\'=1+1;-5,00;"c""d"\r\n');
    const categories = Object.fromEntries(CATEGORIES.map((c) => [c, c])) as Record<Category, string>;
    const labels = { header: ['Data', 'Cat', 'Descr', 'km', 'Importo'] as const, categories, total: 'Totale', advance: 'Anticipo', balance: 'Saldo' };
    const csv = expensesCsv(computeExpenses(report([row()], { advance: '20' }), 'it'), labels, 'it');
    expect(csv).toContain('02/03/2026;meals;Pranzo;;12,50\r\n');
    expect(csv).toContain('Saldo;;;;7,50\r\n');
  });
});

describe('PDF', () => {
  const rl: ReceiptLabels = {
    title: 'Ricevuta', number: 'N.', date: 'Data', from: 'Ricevo da', to: 'Riceve', sum: 'La somma di', words: 'In lettere', reason: 'Causale',
    payment: 'Pagamento', method: 'Contanti', signature: 'Firma', disclaimer: 'Non è un documento fiscale.',
  };
  const el: ExpenseLabels = {
    title: 'Nota spese', number: 'N.', date: 'Data', person: 'Nome', header: ['Data', 'Categoria', 'Descrizione', 'km', 'Importo'],
    categories: Object.fromEntries(CATEGORIES.map((c) => [c, c])) as Record<Category, string>, total: 'Totale spese', advance: 'Anticipi',
    refund: 'Da rimborsare', giveBack: 'Da restituire', mileage: '{km} km a {rate} al km', signature: 'Firma', approval: 'Approvazione',
    disclaimer: 'Non è un documento fiscale.',
  };
  it('ricevuta: una pagina con tutti i testi', async () => {
    const pages = await pagesText(await buildReceiptPdf(receipt, 123456, 'EUR', 'it', rl));
    expect(pages.length).toBe(1);
    for (const s of ['RICEVUTA', 'N. 12', 'Torino, 02/03/2026', 'Mario Rossi', 'Anna Verdi', '1.234,56', 'milleduecentotrentaquattro/56', 'Lezioni di pianoforte', 'Contanti', 'Non è un documento fiscale.']) {
      expect(pages[0]).toContain(s);
    }
  });
  it('nota spese: più pagine, intestazione ripetuta, nessuna riga persa', async () => {
    const input = report(Array.from({ length: 90 }, (_, i) => row({ desc: `Voce ${i + 1}` })), { advance: '2000' });
    const r = computeExpenses(input, 'it');
    const pages = await pagesText(await buildExpensePdf(input, r, 'EUR', 'it', el));
    expect(pages.length).toBeGreaterThan(1);
    const all = pages.join('\n');
    for (let i = 1; i <= 90; i++) expect(all).toMatch(new RegExp(`\\nVoce ${i}\\n`));
    for (const p of pages.filter((p) => p.includes('Voce '))) expect(p).toContain('Descrizione');
    expect(all).toContain('Da restituire');
    expect(all).toContain('875,00');
    expect(pages.at(-1)).toContain(`${pages.length}/${pages.length}`);
  });
  it('nota spese breve: una pagina con i chilometri', async () => {
    const input = report([row({ category: 'km', amount: '', km: '140', desc: 'Torino–Milano' })]);
    const pages = await pagesText(await buildExpensePdf(input, computeExpenses(input, 'it'), 'EUR', 'it', el));
    expect(pages.length).toBe(1);
    expect(pages[0]).toContain('140 km a 0,42 EUR al km');
    expect(pages[0]).toContain('58,80');
  });
});
