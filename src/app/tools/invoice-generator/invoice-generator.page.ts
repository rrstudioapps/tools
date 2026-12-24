// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './invoice-generator.share';
import { INV_DICTIONARIES } from './invoice-generator.i18n';
import {
  CURRENCIES, DOC_TYPES, MAX_DESC, MAX_LINES, computeDocument, formatMoney, formatPercent,
  type Currency, type DiscountMode, type DocError, type DocType, type InvoiceInput, type LineInput, type Party,
} from './invoice-generator';
import { buildInvoicePdf, type PdfLabels } from './invoice-generator-pdf';

type PartyKey = 'issuer' | 'customer';
type FormState = Omit<InvoiceInput, 'lines'>;
interface Row extends LineInput {
  /** Identificatore stabile: tiene il fuoco sui campi quando si aggiungono o tolgono righe. */
  uid: number;
}

const EMPTY_PARTY: Party = { name: '', address: '', vat: '', taxCode: '' };

@Component({
  selector: 'app-invoice-generator',
  imports: [ShareLink, PrivacyNote, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invoice-generator.page.html',
  styleUrl: './invoice-generator.page.scss',
})
export class InvoiceGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly form = signal<FormState>({
    type: 'invoice', number: '', date: '', due: '', issuer: { ...EMPTY_PARTY }, customer: { ...EMPTY_PARTY },
    discountMode: 'percent', discount: '', stamp: false, withholding: false, withholdingRate: '20', notes: '', iban: '',
    currency: 'EUR', defaultVat: '22',
  });
  private nextUid = 2;
  protected readonly rows = signal<Row[]>([{ uid: 1, desc: '', qty: '1', price: '', vat: '' }]);
  protected readonly busy = signal(false);
  protected readonly pdfError = signal(false);

  protected readonly maxLines = MAX_LINES;
  protected readonly currencies = CURRENCIES;
  protected readonly parties = [
    { key: 'issuer', title: 'inv.issuer' },
    { key: 'customer', title: 'inv.customer' },
  ] as const;
  protected readonly partyFields = [
    { key: 'name', label: 'inv.name', multi: false },
    { key: 'address', label: 'inv.address', multi: true },
    { key: 'vat', label: 'inv.vat', multi: false },
    { key: 'taxCode', label: 'inv.cf', multi: false },
  ] as const;

  protected readonly types = computed<SegmentOption<DocType>[]>(() =>
    DOC_TYPES.map((t) => ({ value: t, label: this.i18n.t('inv.type.' + t) })),
  );
  protected readonly modes = computed<SegmentOption<DiscountMode>[]>(() => [
    { value: 'percent', label: this.i18n.t('inv.discount.percent') },
    { value: 'amount', label: this.i18n.t('inv.discount.amount') },
  ]);

  private readonly input = computed<InvoiceInput>(() => ({
    ...this.form(),
    lines: this.rows().map(({ desc, qty, price, vat }) => ({ desc, qty, price, vat })),
  }));
  protected readonly result = computed(() => computeDocument(this.input(), this.i18n.lang()));
  /** Finché non si tocca il modulo, ciò che manca è un elenco neutro e non un errore. */
  protected readonly touched = signal(false);
  protected readonly errors = computed<DocError[]>(() => {
    const r = this.result();
    return r.ok ? [] : r.errors;
  });
  /** Messaggi di errore già tradotti, nell'ordine delle righe. */
  protected readonly errorTexts = computed(() =>
    this.errors().map((e) =>
      this.i18n.t('inv.err.' + e.code, { n: (e.line ?? 0) + 1, max: e.code === 'tooMany' ? MAX_LINES : MAX_DESC }),
    ),
  );
  protected readonly lang = computed(() => this.i18n.lang());

  /** Righe del riepilogo dei totali. */
  protected readonly summary = computed(() => {
    const r = this.result();
    if (!r.ok) return [];
    const t = r.totals;
    const lang = this.lang();
    const cur = this.form().currency;
    const m = (c: number) => formatMoney(c, cur, lang);
    const out: { id: string; label: string; value: string; strong?: boolean }[] = [{ id: 'subtotal', label: this.i18n.t('inv.t.subtotal'), value: m(t.subtotalCents) }];
    if (t.discountCents > 0) {
      out.push({ id: 'discount', label: this.i18n.t('inv.t.discount'), value: '-' + m(t.discountCents) });
      out.push({ id: 'taxable', label: this.i18n.t('inv.t.taxable'), value: m(t.taxableCents) });
    }
    t.vatGroups.forEach((g, i) =>
      out.push({
        id: 'vat-' + i,
        label: this.i18n.t('inv.t.vatOn', { rate: formatPercent(g.rateBp, lang), base: m(g.taxableCents) }),
        value: m(g.vatCents),
      }),
    );
    out.push({ id: 'vat', label: this.i18n.t('inv.t.vat'), value: m(t.vatCents) });
    if (t.stampCents > 0) out.push({ id: 'stamp', label: this.i18n.t('inv.t.stamp'), value: m(t.stampCents) });
    out.push({ id: 'total', label: this.i18n.t('inv.t.total'), value: m(t.totalCents), strong: true });
    if (this.form().withholding) {
      out.push({ id: 'withholding', label: this.i18n.t('inv.t.withholding'), value: '-' + m(t.withholdingCents) });
      out.push({ id: 'payable', label: this.i18n.t('inv.t.payable'), value: m(t.payableCents), strong: true });
    }
    return out;
  });

  /** Importo di ogni riga valida, per indice della riga digitata (vuoto se la riga non è valida). */
  protected readonly lineAmounts = computed(() => {
    const r = this.result();
    const map = new Map<number, string>();
    if (!r.ok) return map;
    const lang = this.lang();
    const cur = this.form().currency;
    let k = 0;
    const filled = this.rows().map((row) => row.desc.trim() !== '' || row.qty.trim() !== '' || row.price.trim() !== '' || row.vat.trim() !== '');
    filled.forEach((f, i) => {
      if (f) map.set(i, formatMoney(r.totals.lineNets[k++], cur, lang));
    });
    return map;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    type: this.form().type,
    currency: this.form().currency,
    vat: this.form().defaultVat.slice(0, 6),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['type'] === 'invoice' || s['type'] === 'quote' || s['type'] === 'receipt') this.setField('type', s['type']);
    if (CURRENCIES.includes(s['currency'] as Currency)) this.setField('currency', s['currency'] as Currency);
    if (typeof s['vat'] === 'string') this.setField('defaultVat', s['vat']);
  }

  constructor() {
    this.i18n.register(INV_DICTIONARIES);
  }

  protected setField<K extends keyof FormState>(key: K, value: FormState[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected setType(value: DocType): void {
    this.setField('type', value);
  }

  protected setParty(who: PartyKey, key: keyof Party, value: string): void {
    this.form.update((f) => ({ ...f, [who]: { ...f[who], [key]: value } }));
  }

  protected setToday(): void {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    this.setField('date', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
  }

  protected setRow(index: number, key: keyof LineInput, value: string): void {
    this.rows.update((rs) => rs.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }

  protected addRow(): void {
    if (this.rows().length >= MAX_LINES) return;
    this.rows.update((rs) => [...rs, { uid: this.nextUid++, desc: '', qty: '1', price: '', vat: '' }]);
  }

  protected removeRow(index: number): void {
    this.rows.update((rs) => (rs.length > 1 ? rs.filter((_, i) => i !== index) : [{ uid: this.nextUid++, desc: '', qty: '1', price: '', vat: '' }]));
  }

  /** True se la riga ha l'errore indicato (per `aria-invalid`). */
  protected hasError(index: number, code: DocError['code']): boolean {
    return this.touched() && this.errors().some((e) => e.line === index && e.code === code);
  }

  protected hasFormError(code: DocError['code']): boolean {
    return this.touched() && this.errors().some((e) => e.line === undefined && e.code === code);
  }

  protected async download(): Promise<void> {
    const r = this.result();
    if (!r.ok || this.busy()) return;
    this.busy.set(true);
    this.pdfError.set(false);
    try {
      const input = this.input();
      const bytes = await buildInvoicePdf({ input, lines: r.lines, totals: r.totals, lang: this.i18n.lang(), labels: this.pdfLabels() });
      const name = safeFileName(`${this.i18n.t('inv.type.' + input.type)} ${input.number}`.trim().replace(/\//g, '-'), 'document');
      saveBytes(bytes, `${name}.pdf`, 'application/pdf');
    } catch {
      this.pdfError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private pdfLabels(): PdfLabels {
    const t = (k: string) => this.i18n.t(k);
    return {
      title: { invoice: t('inv.type.invoice'), quote: t('inv.type.quote'), receipt: t('inv.type.receipt') },
      number: t('inv.pdf.number'), date: t('inv.date'),
      due: { invoice: t('inv.due.invoice'), quote: t('inv.due.quote'), receipt: '' },
      from: t('inv.issuer'), to: t('inv.customer'), vatId: t('inv.vat'), taxCode: t('inv.cf'),
      desc: t('inv.desc'), qty: t('inv.qty'), price: t('inv.price'), vat: t('inv.pdf.vat'), amount: t('inv.pdf.amount'),
      subtotal: t('inv.t.subtotal'), discount: t('inv.t.discount'), taxable: t('inv.t.taxable'),
      vatOn: this.i18n.t('inv.t.vatOn', { rate: '{rate}', base: '{base}' }), stamp: t('inv.t.stamp'), total: t('inv.t.total'),
      withholding: t('inv.t.withholding'), payable: t('inv.t.payable'), notes: t('inv.pdf.notes'), iban: 'IBAN',
      pageOf: this.i18n.t('inv.pdf.pageOf', { n: '{n}', total: '{total}' }),
    };
  }
}
