// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { unsupportedChars } from '../cv-builder/pdf-flow';
import { CURRENCIES, formatDate, formatMoney, type Currency } from '../invoice-generator/invoice-generator';
import {
  CATEGORIES, MAX_LONG, MAX_ROWS, MAX_SHORT, PAYMENTS, amountInWords, checkReceipt, computeExpenses, expensesCsv, formatKm, formatRate, plainAmount, toCsv,
  type Category, type ExpenseInput, type ExpenseRow, type Mode, type ReceiptInput,
} from './receipt-expense-report';
import { RCX_DICTIONARIES } from './receipt-expense-report.i18n';
import { SHARE_SCHEMA } from './receipt-expense-report.share';

const emptyReceipt = (): ReceiptInput => ({ number: '', date: '', place: '', payer: '', payee: '', amount: '', reason: '', payment: 'none' });
const emptyRow = (): ExpenseRow => ({ date: '', category: 'travel', desc: '', amount: '', km: '' });
const emptyExpenses = (): ExpenseInput => ({ title: '', person: '', number: '', date: '', rate: '', advance: '', rows: [emptyRow()] });

@Component({
  selector: 'app-receipt-expense-report',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipt-expense-report.page.html',
  styleUrl: './receipt-expense-report.page.scss',
})
export class ReceiptExpenseReportPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('receipt');
  protected readonly currency = signal<Currency>('EUR');
  protected readonly receipt = signal<ReceiptInput>(emptyReceipt());
  protected readonly expenses = signal<ExpenseInput>(emptyExpenses());
  protected readonly busy = signal(false);
  protected readonly pdfError = signal(false);
  protected readonly done = signal(false);
  /** Finché non si tocca il modulo, ciò che manca è un elenco neutro e non un errore. */
  protected readonly touched = signal(false);

  protected readonly maxShort = MAX_SHORT;
  protected readonly maxLong = MAX_LONG;
  protected readonly maxRows = MAX_ROWS;
  protected readonly currencies = CURRENCIES;
  protected readonly payments = PAYMENTS;
  protected readonly categories = CATEGORIES;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'receipt', label: this.i18n.t('rcx.mode.receipt') },
    { value: 'expenses', label: this.i18n.t('rcx.mode.expenses') },
  ]);

  private readonly checked = computed(() => checkReceipt(this.receipt(), this.i18n.lang()));
  protected readonly report = computed(() => computeExpenses(this.expenses(), this.i18n.lang()));
  protected readonly receiptAmount = computed(() => {
    const cents = this.checked().cents;
    return cents === null ? '' : this.money(cents);
  });
  protected readonly words = computed(() => {
    const cents = this.checked().cents;
    return cents === null ? '' : amountInWords(cents, this.currency(), this.i18n.lang());
  });
  protected readonly mileage = computed(() => {
    const r = this.report();
    if (!r.kmHundredths || r.rateE4 === null) return '';
    const lang = this.i18n.lang();
    return this.i18n.t('rcx.mileage', { km: formatKm(r.kmHundredths, lang), rate: `${formatRate(r.rateE4, lang)} ${this.currency()}` });
  });

  protected readonly errorTexts = computed(() => {
    if (this.mode() === 'receipt') return this.checked().errors.map((e) => this.i18n.t('rcx.err.' + e));
    const r = this.report();
    const out = r.errors.map((e) => this.i18n.t(e.code === 'amount' ? 'rcx.err.rowAmount' : 'rcx.err.' + e.code, { n: e.row ?? 0 }));
    if (!r.errors.length && !r.lines.length) out.push(this.i18n.t('rcx.err.noRows'));
    return out;
  });
  protected readonly ready = computed(() => this.errorTexts().length === 0);

  protected readonly lost = computed(() => {
    const r = this.receipt();
    const e = this.expenses();
    const texts =
      this.mode() === 'receipt'
        ? [r.number, r.place, r.payer, r.payee, r.reason]
        : [e.title, e.person, e.number, ...e.rows.map((row) => row.desc)];
    return unsupportedChars(texts).join(' ');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode(), currency: this.currency() });
  protected restoreShared(data: ShareData): void {
    if (data['mode'] === 'receipt' || data['mode'] === 'expenses') this.mode.set(data['mode']);
    const currency = CURRENCIES.find((c) => c === data['currency']);
    if (currency) this.currency.set(currency);
  }

  constructor() {
    this.i18n.register(RCX_DICTIONARIES);
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.currency(), this.i18n.lang());
  }

  protected edited(): void {
    this.touched.set(true);
    this.done.set(false);
    this.pdfError.set(false);
  }

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.touched.set(false);
    this.done.set(false);
    this.pdfError.set(false);
  }

  protected setCurrency(value: string): void {
    const currency = CURRENCIES.find((c) => c === value);
    if (currency) this.currency.set(currency);
    this.done.set(false);
  }

  protected setReceipt(key: keyof ReceiptInput, value: string): void {
    this.receipt.update((r) => ({ ...r, [key]: value }));
  }

  protected setExpense(key: Exclude<keyof ExpenseInput, 'rows'>, value: string): void {
    this.expenses.update((e) => ({ ...e, [key]: value }));
  }

  protected setRow(index: number, key: keyof ExpenseRow, value: string): void {
    this.expenses.update((e) => ({ ...e, rows: e.rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)) }));
  }

  /** La nuova riga riprende data e categoria dell'ultima, che di solito si ripetono. */
  protected addRow(): void {
    this.expenses.update((e) => {
      if (e.rows.length >= MAX_ROWS) return e;
      const last = e.rows.at(-1);
      return { ...e, rows: [...e.rows, { ...emptyRow(), date: last?.date ?? '', category: last?.category ?? 'travel' }] };
    });
    this.done.set(false);
  }

  protected removeRow(index: number): void {
    this.expenses.update((e) => ({ ...e, rows: e.rows.filter((_, i) => i !== index) }));
    this.edited();
  }

  protected clear(): void {
    if (this.mode() === 'receipt') this.receipt.set(emptyReceipt());
    else this.expenses.set(emptyExpenses());
    this.touched.set(false);
    this.done.set(false);
    this.pdfError.set(false);
  }

  private fileName(extension: string): string {
    const receipt = this.mode() === 'receipt';
    const number = (receipt ? this.receipt().number : this.expenses().number).trim();
    const base = this.i18n.t(receipt ? 'rcx.file.receipt' : 'rcx.file.expenses');
    return `${safeFileName(number ? `${base}-${number}` : base, base)}.${extension}`;
  }

  protected async downloadPdf(): Promise<void> {
    if (!this.ready() || this.busy()) return;
    this.busy.set(true);
    this.pdfError.set(false);
    this.done.set(false);
    try {
      const pdf = await import('./receipt-expense-report-pdf');
      const t = (key: string) => this.i18n.t(key);
      const lang = this.i18n.lang();
      const name = this.fileName('pdf');
      let bytes: Uint8Array;
      if (this.mode() === 'receipt') {
        const input = this.receipt();
        const cents = this.checked().cents;
        if (cents === null) return;
        bytes = await pdf.buildReceiptPdf(input, cents, this.currency(), lang, {
          title: t('rcx.doc.receipt'), number: t('rcx.doc.num'), date: t('rcx.date'), from: t('rcx.doc.from'), to: t('rcx.doc.to'),
          sum: t('rcx.doc.sum'), words: t('rcx.doc.words'), reason: t('rcx.reason'), payment: t('rcx.payment'),
          method: input.payment === 'none' ? '' : t('rcx.payment.' + input.payment),
          signature: t('rcx.doc.signature'), disclaimer: t('rcx.notFiscal'),
        });
      } else {
        bytes = await pdf.buildExpensePdf(this.expenses(), this.report(), this.currency(), lang, {
          title: t('rcx.doc.expenses'), number: t('rcx.doc.num'), date: t('rcx.date'), person: t('rcx.person'),
          header: this.csvHeader(), categories: this.categoryNames(), total: t('rcx.total'), advance: t('rcx.total.advance'),
          refund: t('rcx.refund'), giveBack: t('rcx.giveBack'),
          // i segnaposto restano: li riempie il generatore del PDF
          mileage: this.i18n.t('rcx.mileage', { km: '{km}', rate: '{rate}' }),
          signature: t('rcx.doc.claimant'), approval: t('rcx.doc.approval'), disclaimer: t('rcx.notFiscal'),
        });
      }
      saveBytes(bytes, name, 'application/pdf');
      this.done.set(true);
    } catch {
      this.pdfError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private csvHeader(): [string, string, string, string, string] {
    const t = (key: string) => this.i18n.t(key);
    return [t('rcx.row.date'), t('rcx.row.category'), t('rcx.row.desc'), 'km', t('rcx.row.amount')];
  }

  private categoryNames(): Record<Category, string> {
    return Object.fromEntries(CATEGORIES.map((c) => [c, this.i18n.t('rcx.category.' + c)])) as Record<Category, string>;
  }

  protected downloadCsv(): void {
    if (!this.ready()) return;
    const lang = this.i18n.lang();
    const t = (key: string) => this.i18n.t(key);
    let csv: string;
    if (this.mode() === 'receipt') {
      const r = this.receipt();
      const cents = this.checked().cents ?? 0;
      csv = toCsv(
        [
          [t('rcx.number'), t('rcx.date'), t('rcx.place'), t('rcx.payer'), t('rcx.payee'), t('rcx.amount'), t('rcx.currency'), t('rcx.words'), t('rcx.reason'), t('rcx.payment')],
          [r.number, formatDate(r.date), r.place, r.payer, r.payee, plainAmount(cents, lang), this.currency(), this.words(), r.reason, r.payment === 'none' ? '' : t('rcx.payment.' + r.payment)],
        ],
        lang,
      );
    } else {
      csv = expensesCsv(
        this.report(),
        { header: this.csvHeader(), categories: this.categoryNames(), total: t('rcx.total'), advance: t('rcx.total.advance'), balance: t(this.report().balanceCents < 0 ? 'rcx.giveBack' : 'rcx.refund') },
        lang,
      );
    }
    saveBytes(new TextEncoder().encode(csv), this.fileName('csv'), 'text/csv;charset=utf-8');
  }
}
