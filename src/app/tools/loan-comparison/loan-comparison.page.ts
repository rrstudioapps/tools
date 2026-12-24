// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, WritableSignal, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { parseCents } from '../break-even-calculator/break-even-calculator';
import { formatMoney } from '../calcolo-iva/iva';
import { parseRate, parseWhole } from '../calcolo-rata-mutuo/mutuo';
import { LNC_DICTIONARIES } from './loan-comparison.i18n';
import { SHARE_SCHEMA } from './loan-comparison.share';
import { LoanSummary, checkpoints, costToDate, lowest, summarizeLoan } from './loan-comparison';

interface LoanFields {
  id: 'a' | 'b' | 'c';
  letter: 'A' | 'B' | 'C';
  amount: WritableSignal<string>;
  tan: WritableSignal<string>;
  months: WritableSignal<string>;
  upfront: WritableSignal<string>;
  monthly: WritableSignal<string>;
}

const fields = (id: LoanFields['id'], letter: LoanFields['letter']): LoanFields => ({
  id,
  letter,
  amount: signal(''),
  tan: signal(''),
  months: signal(''),
  upfront: signal(''),
  monthly: signal(''),
});

@Component({
  selector: 'app-loan-comparison',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './loan-comparison.page.html',
  styleUrl: './loan-comparison.page.scss',
})
export class LoanComparisonPage {
  protected readonly i18n = inject(I18nService);

  private readonly all = [fields('a', 'A'), fields('b', 'B'), fields('c', 'C')];
  protected readonly three = signal(false);
  protected readonly loans = computed(() => (this.three() ? this.all : this.all.slice(0, 2)));

  /** Per ogni prestito visibile: errori dei campi e, se è completo e valido, il riepilogo. */
  protected readonly views = computed(() =>
    this.loans().map((f) => {
      const lang = this.i18n.lang();
      const money = (t: string) => (t.trim() === '' ? 0 : parseCents(t, lang));
      const amount = parseCents(f.amount(), lang);
      const tan = parseRate(f.tan());
      const months = parseWhole(f.months());
      const upfront = money(f.upfront());
      const monthly = money(f.monthly());
      const errors = {
        amount: f.amount().trim() !== '' && !amount,
        tan: f.tan().trim() !== '' && tan === null,
        months: f.months().trim() !== '' && (months === null || months < 1 || months > 600),
        upfront: upfront === null,
        monthly: monthly === null,
      };
      let summary: LoanSummary | null = null;
      if (amount && tan !== null && months && upfront !== null && monthly !== null) {
        const o = summarizeLoan({ capital: amount, tan, months, upfront, monthly });
        if (o.ok) summary = o.summary;
      }
      return { f, amount, errors, summary };
    }),
  );

  /** Prestiti calcolati, con la loro lettera. */
  protected readonly done = computed(() =>
    this.views().flatMap((v) => (v.summary ? [{ letter: v.f.letter, amount: v.amount, s: v.summary }] : [])),
  );
  protected readonly cheapest = computed(() => this.letters(lowest(this.done().map((d) => d.s.cost))));
  protected readonly bestRate = computed(() => this.letters(lowest(this.done().map((d) => d.s.effectiveRate))));
  protected readonly differentAmounts = computed(() => new Set(this.done().map((d) => d.amount)).size > 1);

  /** Interessi e costi accumulati nel tempo, con la differenza rispetto al primo prestito. */
  protected readonly timeline = computed(() => {
    const done = this.done();
    if (done.length < 2) return [];
    return checkpoints(done.map((d) => d.s)).map((month) => {
      const costs = done.map((d) => costToDate(d.s, month));
      return { month, costs, diffs: costs.slice(1).map((c) => c - costs[0]) };
    });
  });

  protected readonly summaryText = computed(() =>
    this.done()
      .map((d) =>
        [
          `${this.i18n.t('lnc.loan', { letter: d.letter })}`,
          `${this.i18n.t('lnc.payment')}: ${this.money(d.s.payment)} €`,
          `${this.i18n.t('lnc.interest')}: ${this.money(d.s.interest)} €`,
          `${this.i18n.t('lnc.fees')}: ${this.money(d.s.fees)} €`,
          `${this.i18n.t('lnc.totalPaid')}: ${this.money(d.s.totalPaid)} €`,
          `${this.i18n.t('lnc.effective')}: ${this.pct(d.s.effectiveRate)}`,
        ].join('\n'),
      )
      .join('\n\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    three: this.three,
    ...Object.fromEntries(
      this.all.flatMap((f) => [
        [f.id + 'Amount', f.amount],
        [f.id + 'Tan', f.tan],
        [f.id + 'Months', f.months],
        [f.id + 'Upfront', f.upfront],
        [f.id + 'Monthly', f.monthly],
      ]),
    ),
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(LNC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  protected clear(): void {
    for (const f of this.all) for (const s of [f.amount, f.tan, f.months, f.upfront, f.monthly]) s.set('');
    this.three.set(false);
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.i18n.locale());
  }

  /** Differenza col segno, per non affidarsi al colore. */
  protected signed(cents: number): string {
    return (cents > 0 ? '+' : '') + this.money(cents);
  }

  protected pct(n: number | null): string {
    return n === null ? this.i18n.t('lnc.na') : formatNumber(n, this.i18n.lang(), 2) + '%';
  }

  private letters(indexes: number[]): string[] {
    return indexes.map((i) => this.done()[i].letter);
  }
}
