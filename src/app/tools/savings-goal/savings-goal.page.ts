// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatMoney } from '../calcolo-iva/iva';
import { SGO_DICTIONARIES } from './savings-goal.i18n';
import { SHARE_SCHEMA } from './savings-goal.share';
import { arrivalMonth, planByDeposit, planByMonths, splitMonths, withoutInterest, type GoalInput, type PlanError } from './savings-goal';

type Mode = 'monthly' | 'time';
type Unit = 'months' | 'years';

@Component({
  selector: 'app-savings-goal',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './savings-goal.page.html',
  styleUrl: './savings-goal.page.scss',
})
export class SavingsGoalPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly mode = signal<Mode>('monthly');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'monthly', label: this.i18n.t('sgo.mode.monthly') },
    { value: 'time', label: this.i18n.t('sgo.mode.time') },
  ]);
  protected readonly targetText = signal('');
  protected readonly initialText = signal('');
  protected readonly rateText = signal('');
  protected readonly durationText = signal('');
  protected readonly unit = signal<Unit>('years');
  protected readonly units = computed<SegmentOption<Unit>[]>(() => [
    { value: 'years', label: this.i18n.t('sgo.unit.years') },
    { value: 'months', label: this.i18n.t('sgo.unit.months') },
  ]);
  protected readonly monthlyText = signal('');

  private readonly goal = computed<GoalInput>(() => ({
    target: this.cents(this.targetText(), NaN),
    initial: this.cents(this.initialText(), 0),
    ratePct: this.num(this.rateText(), 0),
  }));
  private readonly months = computed(() => this.num(this.durationText(), NaN) * (this.unit() === 'years' ? 12 : 1));

  /** null finché mancano l'obiettivo e la durata (o il versamento). */
  private readonly outcome = computed(() => {
    const second = this.mode() === 'monthly' ? this.durationText() : this.monthlyText();
    if (this.targetText().trim() === '' || second.trim() === '') return null;
    return this.mode() === 'monthly' ? planByMonths(this.goal(), this.months()) : planByDeposit(this.goal(), this.cents(this.monthlyText(), NaN));
  });
  protected readonly plan = computed(() => {
    const o = this.outcome();
    return o?.ok ? o.plan : null;
  });
  protected readonly error = computed<PlanError | null>(() => {
    const o = this.outcome();
    return o && !o.ok ? o.error : null;
  });

  /** Versamento che servirebbe senza interessi (solo se c'è un tasso e si cerca l'importo). */
  protected readonly plain = computed(() =>
    this.mode() === 'monthly' && this.plan() && this.goal().ratePct > 0 ? withoutInterest(this.goal(), this.months()) : null,
  );

  protected readonly duration = computed(() => {
    const p = this.plan();
    return p ? this.span(p.months) : '';
  });

  /** Mese di arrivo contando da oggi: solo nel browser, l'ora corrente non va nell'HTML prerenderizzato. */
  protected readonly arrival = computed(() => {
    const p = this.plan();
    if (!p || !this.browser) return '';
    const now = new Date();
    const a = arrivalMonth(now.getFullYear(), now.getMonth(), p.months);
    return new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(a.year, a.month, 1));
  });

  // --- link di condivisione ---
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode,
    targetText: this.targetText,
    initialText: this.initialText,
    rateText: this.rateText,
    durationText: this.durationText,
    unit: this.unit,
    monthlyText: this.monthlyText,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(SGO_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  protected clear(): void {
    for (const s of [this.targetText, this.initialText, this.rateText, this.durationText, this.monthlyText]) s.set('');
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.i18n.locale()) + ' €';
  }

  /** «2 anni e 10 mesi»; i mesi a zero e gli anni a zero non si scrivono. */
  protected span(total: number): string {
    const { years, months } = splitMonths(total);
    const part = (n: number, key: string) => this.i18n.t(`sgo.${key}.${n === 1 ? 'one' : 'many'}`, { n: formatNumber(n, this.i18n.lang(), 0) });
    const parts = [years > 0 ? part(years, 'year') : '', months > 0 ? part(months, 'month') : ''].filter(Boolean);
    return parts.join(this.i18n.t('sgo.and'));
  }

  private num(text: string, empty: number): number {
    return text.trim() === '' ? empty : (parseDecimal(text, this.i18n.lang()) ?? NaN);
  }

  /** Importo digitato → centesimi interi. */
  private cents(text: string, empty: number): number {
    const n = this.num(text.replace('€', ''), empty / 100);
    return Math.round(n * 100);
  }
}
