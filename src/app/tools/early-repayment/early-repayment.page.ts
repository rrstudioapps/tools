// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { parseCents } from '../break-even-calculator/break-even-calculator';
import { formatMoney, parsePercent } from '../calcolo-iva/iva';
import { PERIODICITY_MONTHS, Periodicity, parseRate, parseWhole } from '../calcolo-rata-mutuo/mutuo';
import { ERP_DICTIONARIES } from './early-repayment.i18n';
import { SHARE_SCHEMA } from './early-repayment.share';
import { RepaymentMode, RepaymentOutcome, compareRows, compareToCsv, computeRepayment } from './early-repayment';

const PAGE_SIZE = 24;

@Component({
  selector: 'app-early-repayment',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './early-repayment.page.html',
  styleUrl: './early-repayment.page.scss',
})
export class EarlyRepaymentPage {
  protected readonly i18n = inject(I18nService);

  protected readonly capitalText = signal('');
  protected readonly tanText = signal('');
  protected readonly monthsText = signal('');
  protected readonly paidText = signal('');
  protected readonly mode = signal<RepaymentMode>('total');
  protected readonly amountText = signal('');
  protected readonly penaltyText = signal('');
  protected readonly feeText = signal('');
  protected readonly periodicity = signal<Periodicity>('monthly');
  protected readonly page = signal(0);

  protected readonly modes = computed<SegmentOption<RepaymentMode>[]>(() =>
    (['total', 'payment', 'duration'] as const).map((value) => ({ value, label: this.i18n.t('erp.mode.' + value) })),
  );
  protected readonly periodicities = computed<SegmentOption<Periodicity>[]>(() =>
    (Object.keys(PERIODICITY_MONTHS) as Periodicity[]).map((value) => ({ value, label: this.i18n.t('erp.period.' + value) })),
  );

  private readonly capital = computed(() => parseCents(this.capitalText(), this.i18n.lang()));
  private readonly tan = computed(() => parseRate(this.tanText()));
  private readonly months = computed(() => parseWhole(this.monthsText()));
  private readonly paid = computed(() => parseWhole(this.paidText()));
  private readonly amount = computed(() => parseCents(this.amountText(), this.i18n.lang()));
  private readonly penalty = computed(() => (this.penaltyText().trim() === '' ? 0 : parsePercent(this.penaltyText())));
  private readonly fee = computed(() => (this.feeText().trim() === '' ? 0 : parseCents(this.feeText(), this.i18n.lang())));

  protected readonly capitalError = computed(() => this.filled(this.capitalText()) && !this.capital());
  protected readonly tanError = computed(() => this.filled(this.tanText()) && this.tan() === null);
  protected readonly monthsError = computed(() => {
    const m = this.months();
    return this.filled(this.monthsText()) && (m === null || m < 1 || m > 600);
  });
  protected readonly penaltyError = computed(() => this.penalty() === null);
  protected readonly feeError = computed(() => this.fee() === null);

  /** null finché mancano i dati o un campo non è leggibile. */
  private readonly outcome = computed<RepaymentOutcome | null>(() => {
    const capital = this.capital();
    const tan = this.tan();
    const months = this.months();
    const paid = this.paid();
    const penaltyBp = this.penalty();
    const fee = this.fee();
    const mode = this.mode();
    const amount = mode === 'total' ? 0 : this.amount();
    if (!capital || tan === null || !months || !this.filled(this.paidText()) || penaltyBp === null || fee === null) return null;
    if (mode !== 'total' && !this.filled(this.amountText())) return null;
    // un valore illeggibile diventa fuori limiti, così l'errore arriva sul campo giusto
    return computeRepayment({ capital, tan, months, periodicity: this.periodicity(), paid: paid ?? -1, mode, amount: amount ?? -1, penaltyBp, fee });
  });
  protected readonly result = computed(() => {
    const o = this.outcome();
    return o?.ok ? o.result : null;
  });
  protected readonly problem = computed(() => {
    const o = this.outcome();
    return o && !o.ok ? o.error : null;
  });

  private readonly allRows = computed(() => {
    const r = this.result();
    return r ? compareRows(r) : [];
  });
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.allRows().length / PAGE_SIZE)));
  protected readonly currentPage = computed(() => Math.min(this.page(), this.pageCount() - 1));
  protected readonly rows = computed(() => this.allRows().slice(this.currentPage() * PAGE_SIZE, (this.currentPage() + 1) * PAGE_SIZE));
  protected readonly pageInfo = computed(() => {
    const rows = this.rows();
    const all = this.allRows();
    if (!rows.length) return '';
    return this.i18n.t('erp.page', { from: rows[0].n, to: rows[rows.length - 1].n, total: all[all.length - 1].n });
  });

  protected readonly summary = computed(() => {
    const r = this.result();
    if (!r) return '';
    const t = (k: string) => this.i18n.t('erp.' + k);
    return [
      `${t('balance')}: ${this.money(r.balance)} €`,
      `${t('dueNow')}: ${this.money(r.dueNow)} €`,
      `${t('saved')}: ${this.money(r.interestSaved)} €`,
      `${t('net')}: ${this.money(r.netSaving)} €`,
      `${t('row.payment')}: ${this.money(r.summaryBefore.payment)} € → ${this.money(r.summaryAfter.payment)} €`,
      `${t('row.count')}: ${r.summaryBefore.count} → ${r.summaryAfter.count}`,
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    capitalText: this.capitalText,
    tanText: this.tanText,
    monthsText: this.monthsText,
    paidText: this.paidText,
    mode: this.mode,
    amountText: this.amountText,
    penaltyText: this.penaltyText,
    feeText: this.feeText,
    periodicity: this.periodicity,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(ERP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  protected clear(): void {
    for (const s of [this.capitalText, this.tanText, this.monthsText, this.paidText, this.amountText, this.penaltyText, this.feeText]) s.set('');
    this.mode.set('total');
    this.periodicity.set('monthly');
    this.page.set(0);
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.i18n.locale());
  }

  protected go(delta: number): void {
    this.page.set(Math.max(0, Math.min(this.pageCount() - 1, this.currentPage() + delta)));
  }

  protected download(): void {
    if (!this.result()) return;
    const col = (k: string) => this.i18n.t('erp.col.' + k);
    const half = (when: string) => ['payment', 'interest', 'principal', 'balance'].map((k) => `${col(k)} ${this.i18n.t(when)}`);
    const csv = compareToCsv(this.allRows(), [col('n'), ...half('erp.before'), ...half('erp.after')], this.i18n.lang());
    const name = this.i18n.lang() === 'it' ? 'piano-estinzione-anticipata.csv' : 'early-repayment-plan.csv';
    saveBytes(new TextEncoder().encode(csv), name, 'text/csv;charset=utf-8');
  }

  private filled(text: string): boolean {
    return text.trim() !== '';
  }
}
