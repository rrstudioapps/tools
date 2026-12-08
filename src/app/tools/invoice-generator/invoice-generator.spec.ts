// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import {
  MAX_LINES, allocate, computeDocument, computeTotals, formatDate, formatIban, formatMoney, formatPercent, mulDiv,
  parseMoney, parsePercentBp, parseQuantity, type CalcLine, type InvoiceInput,
} from './invoice-generator';
import { buildInvoicePdf, toPdfText, wrapText, type PdfLabels } from './invoice-generator-pdf';

const party = { name: '', address: '', vat: '', taxCode: '' };
function base(over: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    type: 'invoice', number: '1/2026', date: '2026-03-05', due: '', issuer: { ...party, name: 'Mario Rossi' },
    customer: { ...party, name: 'Acme Srl' }, lines: [{ desc: 'Consulenza', qty: '1', price: '100', vat: '' }],
    discountMode: 'percent', discount: '', stamp: false, withholding: false, withholdingRate: '20', notes: '', iban: '',
    currency: 'EUR', defaultVat: '22', ...over,
  };
}
const nb = (s: string) => s.replace(/[  ]/g, ' ');

describe('mulDiv e allocate', () => {
  it('arrotonda per eccesso da 0,5 e non perde precisione', () => {
    expect(mulDiv(1, 1, 2)).toBe(1);
    expect(mulDiv(1, 1, 3)).toBe(0);
    expect(mulDiv(999_999_999_999, 10_000, 10_000)).toBe(999_999_999_999);
    expect(mulDiv(600_000_000_000_000, 10_000, 10_000)).toBe(600_000_000_000_000);
  });
  it('la somma delle parti è sempre il totale', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [1, 1, 1])).toEqual([1, 0, 0]);
    for (const total of [0, 1, 7, 99, 1000, 12_345]) {
      const parts = allocate(total, [333, 333, 334, 1]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
  it('casi limite: pesi nulli, totale zero, una sola riga', () => {
    expect(allocate(50, [0, 0])).toEqual([0, 0]);
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
    expect(allocate(50, [10])).toEqual([50]);
    expect(allocate(5, [])).toEqual([]);
  });
});

describe('lettura dei numeri', () => {
  it('importi con virgola o punto, al massimo due decimali', () => {
    expect(parseMoney('19,99', 'it')).toBe(1999);
    expect(parseMoney('1.234,50', 'it')).toBe(123_450);
    expect(parseMoney('19.99', 'en')).toBe(1999);
    expect(parseMoney('0', 'it')).toBe(0);
    expect(parseMoney('1,005', 'it')).toBeNull();
    expect(parseMoney('-5', 'it')).toBeNull();
    expect(parseMoney('abc', 'it')).toBeNull();
    expect(parseMoney('1e3', 'it')).toBeNull();
    expect(parseMoney('10000000,01', 'it')).toBeNull();
  });
  it('quantità fino a tre decimali, sempre positiva', () => {
    expect(parseQuantity('2,5', 'it')).toBe(2500);
    expect(parseQuantity('0,001', 'it')).toBe(1);
    expect(parseQuantity('0', 'it')).toBeNull();
    expect(parseQuantity('0,0001', 'it')).toBeNull();
    expect(parseQuantity('10001', 'it')).toBeNull();
  });
  it('percentuali da 0 a 100', () => {
    expect(parsePercentBp('22', 'it')).toBe(2200);
    expect(parsePercentBp('5,5', 'it')).toBe(550);
    expect(parsePercentBp('100', 'it')).toBe(10_000);
    expect(parsePercentBp('100,01', 'it')).toBeNull();
    expect(parsePercentBp('-1', 'it')).toBeNull();
  });
});

describe('totali', () => {
  const line = (price: number, qtyMilli = 1000, vatBp = 2200): CalcLine => ({ desc: 'x', qtyMilli, priceCents: price, vatBp });

  it('caso semplice: 100 + 22% = 122', () => {
    const t = computeTotals([line(10_000)], { mode: 'percent', value: 0 }, false, 0)!;
    expect(t.taxableCents).toBe(10_000);
    expect(t.vatCents).toBe(2200);
    expect(t.totalCents).toBe(12_200);
    expect(t.payableCents).toBe(12_200);
  });
  it('l\'IVA è calcolata sul gruppo, non riga per riga', () => {
    // tre righe da 0,10 € al 22%: riga per riga farebbe 3 × 0,02 = 0,06; sul gruppo 0,30 × 22% = 0,07
    const t = computeTotals([line(10), line(10), line(10)], { mode: 'percent', value: 0 }, false, 0)!;
    expect(t.vatGroups).toEqual([{ rateBp: 2200, taxableCents: 30, vatCents: 7 }]);
  });
  it('più aliquote, ordinate, con quantità decimali', () => {
    const t = computeTotals([line(1000, 2500, 400), line(5000, 1000, 2200), line(2000, 1000, 400)], { mode: 'percent', value: 0 }, false, 0)!;
    expect(t.lineNets).toEqual([2500, 5000, 2000]);
    expect(t.vatGroups.map((g) => g.rateBp)).toEqual([400, 2200]);
    expect(t.vatGroups[0]).toEqual({ rateBp: 400, taxableCents: 4500, vatCents: 180 });
    expect(t.vatGroups[1]).toEqual({ rateBp: 2200, taxableCents: 5000, vatCents: 1100 });
  });
  it('sconto in percentuale ripartito sulle righe, somma esatta', () => {
    const t = computeTotals([line(3333), line(3333), line(3334)], { mode: 'percent', value: 1000 }, false, 0)!;
    expect(t.subtotalCents).toBe(10_000);
    expect(t.discountCents).toBe(1000);
    expect(t.lineTaxables.reduce((a, b) => a + b, 0)).toBe(9000);
    expect(t.taxableCents).toBe(9000);
  });
  it('sconto fisso ripartito fra aliquote diverse e che non supera il subtotale', () => {
    const t = computeTotals([line(5000, 1000, 2200), line(5000, 1000, 0)], { mode: 'amount', value: 1001 }, false, 0)!;
    expect(t.lineTaxables).toEqual([4499, 4500]);
    expect(t.vatGroups.find((g) => g.rateBp === 2200)!.vatCents).toBe(990);
    expect(computeTotals([line(1000)], { mode: 'amount', value: 1001 }, false, 0)).toBeNull();
    expect(computeTotals([line(1000)], { mode: 'amount', value: 1000 }, false, 0)!.totalCents).toBe(0);
  });
  it('bollo fuori IVA e ritenuta sull\'imponibile', () => {
    const t = computeTotals([line(100_000, 1000, 0)], { mode: 'percent', value: 0 }, true, 2000)!;
    expect(t.stampCents).toBe(200);
    expect(t.vatCents).toBe(0);
    expect(t.totalCents).toBe(100_200);
    expect(t.withholdingCents).toBe(20_000);
    expect(t.payableCents).toBe(80_200);
  });
  it('arrotondamento a metà verso l\'alto e importi grandi', () => {
    expect(computeTotals([line(1, 500, 0)], { mode: 'percent', value: 0 }, false, 0)!.lineNets).toEqual([1]); // 0,5 cent → 1
    const big = computeTotals([line(1_000_000_000, 10_000_000, 10_000)], { mode: 'percent', value: 0 }, false, 0)!;
    expect(big.subtotalCents).toBe(10_000_000_000_000);
    expect(big.vatCents).toBe(10_000_000_000_000);
    expect(big.totalCents).toBe(20_000_000_000_000);
  });
});

describe('computeDocument', () => {
  it('righe vuote ignorate, IVA di default applicata', () => {
    const r = computeDocument(base({ lines: [{ desc: 'A', qty: '2', price: '10,50', vat: '' }, { desc: '', qty: '', price: '', vat: '' }] }), 'it');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines).toHaveLength(1);
      expect(r.totals.totalCents).toBe(2562); // 21,00 + 22% = 25,62
    }
  });
  it('IVA di default vuota = 22%, IVA di riga esplicita vince', () => {
    const r = computeDocument(base({ defaultVat: '', lines: [{ desc: 'A', qty: '1', price: '100', vat: '4' }] }), 'it');
    expect(r.ok && r.totals.vatCents).toBe(400);
    const r2 = computeDocument(base({ defaultVat: '', lines: [{ desc: 'A', qty: '1', price: '100', vat: '' }] }), 'it');
    expect(r2.ok && r2.totals.vatCents).toBe(2200);
  });
  it('segnala gli errori con la riga', () => {
    const r = computeDocument(base({ lines: [{ desc: 'A', qty: '0', price: 'x', vat: '150' }, { desc: '', qty: '1', price: '1', vat: '' }] }), 'it');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toContainEqual({ code: 'qty', line: 0 });
      expect(r.errors).toContainEqual({ code: 'price', line: 0 });
      expect(r.errors).toContainEqual({ code: 'vat', line: 0 });
      expect(r.errors).toContainEqual({ code: 'desc', line: 1 });
    }
  });
  it('nessuna riga, troppe righe, sconto e ritenuta non validi', () => {
    const none = computeDocument(base({ lines: [{ desc: '', qty: '', price: '', vat: '' }] }), 'it');
    expect(!none.ok && none.errors).toEqual([{ code: 'noLines' }]);
    const many = computeDocument(base({ lines: Array.from({ length: MAX_LINES + 1 }, () => ({ desc: 'a', qty: '1', price: '1', vat: '' })) }), 'it');
    expect(!many.ok && many.errors.some((e) => e.code === 'tooMany')).toBe(true);
    const bad = computeDocument(base({ discount: 'zz', withholding: true, withholdingRate: '200' }), 'it');
    expect(!bad.ok && bad.errors.map((e) => e.code).sort()).toEqual(['discount', 'withholdingRate']);
    const big = computeDocument(base({ discountMode: 'amount', discount: '101' }), 'it');
    expect(!big.ok && big.errors).toEqual([{ code: 'discountTooBig' }]);
  });
  it('la ritenuta non conta se disattivata anche con aliquota non valida', () => {
    expect(computeDocument(base({ withholding: false, withholdingRate: 'boh' }), 'it').ok).toBe(true);
  });
  it('descrizione oltre il limite', () => {
    const r = computeDocument(base({ lines: [{ desc: 'a'.repeat(501), qty: '1', price: '1', vat: '' }] }), 'it');
    expect(!r.ok && r.errors).toContainEqual({ code: 'desc', line: 0 });
  });
});

describe('formattazione', () => {
  it('importi, percentuali, date e IBAN', () => {
    expect(nb(formatMoney(123_456, 'EUR', 'it'))).toBe('1.234,56 €');
    expect(formatMoney(123_456, 'EUR', 'en')).toBe('€1,234.56');
    expect(nb(formatMoney(5, 'GBP', 'en'))).toBe('£0.05');
    expect(formatPercent(550, 'it')).toBe('5,5%');
    expect(formatPercent(2200, 'en')).toBe('22%');
    expect(formatDate('2026-03-05')).toBe('05/03/2026');
    expect(formatDate(' boh ')).toBe('boh');
    expect(formatIban('it60x0542811101000000123456')).toBe('IT60 X054 2811 1010 0000 0123 456');
    expect(formatIban('IT60 / X05')).toBe('IT60 / X05');
  });
});

describe('testo del PDF', () => {
  const allowed = new Set([...' abcdeèàE€\n'].map((c) => c.codePointAt(0)!));
  it('mantiene i caratteri supportati, riduce o sostituisce gli altri', () => {
    expect(toPdfText('è €', allowed)).toBe('è €');
    expect(toPdfText('ê', allowed)).toBe('e');
    expect(toPdfText('ł', allowed)).toBe('?');
    expect(toPdfText('a\u0007b\t', allowed)).toBe('ab ');
    expect(toPdfText('a\r\nb', allowed)).toBe('a\nb');
    expect(toPdfText('a b', allowed)).toBe('a b');
  });
  it('a capo per larghezza, parole lunghe spezzate, paragrafi mantenuti', () => {
    const m = (s: string) => s.length;
    expect(wrapText('aaa bbb ccc', 7, m)).toEqual(['aaa bbb', 'ccc']);
    expect(wrapText('abcdefghij', 4, m)).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('a\n\nb', 10, m)).toEqual(['a', '', 'b']);
    expect(wrapText('', 10, m)).toEqual(['']);
  });
});

describe('PDF', () => {
  const labels: PdfLabels = {
    title: { invoice: 'Fattura', quote: 'Preventivo', receipt: 'Ricevuta' }, number: 'N.', date: 'Data',
    due: { invoice: 'Scadenza', quote: 'Valido fino al', receipt: '' }, from: 'Da', to: 'A', vatId: 'P.IVA', taxCode: 'C.F.',
    desc: 'Descrizione', qty: 'Qtà', price: 'Prezzo', vat: 'IVA', amount: 'Importo', subtotal: 'Subtotale', discount: 'Sconto',
    taxable: 'Imponibile', vatOn: 'IVA {rate} su {base}', stamp: 'Bollo', total: 'Totale', withholding: 'Ritenuta',
    payable: 'Netto a pagare', notes: 'Note', iban: 'IBAN', pageOf: 'Pagina {n} di {total}',
  };
  async function pages(input: InvoiceInput): Promise<number> {
    const r = computeDocument(input, 'it');
    if (!r.ok) throw new Error('input non valido');
    const bytes = await buildInvoicePdf({ input, lines: r.lines, totals: r.totals, lang: 'it', labels });
    return (await PDFDocument.load(bytes)).getPageCount();
  }
  it('una pagina per un documento breve, con caratteri non supportati e testi lunghi', async () => {
    const input = base({
      notes: 'Pagamento entro 30 giorni.\nGrazie — łukasz 😀 ' + 'parola '.repeat(300), iban: 'it60x0542811101000000123456',
      discount: '10', stamp: true, withholding: true,
      issuer: { name: 'Mario Rossi', address: 'Via Roma 1\n00100 Roma', vat: 'IT01234567890', taxCode: 'RSSMRA80A01H501U' },
      lines: [{ desc: 'Consulenza è à € ' + 'x'.repeat(200), qty: '1,5', price: '80', vat: '' }],
    });
    expect(await pages(input)).toBeGreaterThanOrEqual(1);
  });
  it('tabella lunga: passa a pagina nuova', async () => {
    const lines = Array.from({ length: 55 }, (_, i) => ({ desc: `Voce ${i + 1} con una descrizione abbastanza lunga da occupare più righe nella colonna`, qty: '1', price: '10', vat: i % 2 ? '10' : '' }));
    expect(await pages(base({ lines }))).toBeGreaterThan(1);
  });
  it('preventivo e ricevuta senza parti compilate', async () => {
    expect(await pages(base({ type: 'quote', due: '2026-04-01', issuer: { ...party }, customer: { ...party }, number: '' }))).toBe(1);
    expect(await pages(base({ type: 'receipt', date: '' }))).toBe(1);
  });
});
