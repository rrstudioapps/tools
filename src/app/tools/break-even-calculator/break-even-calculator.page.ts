// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatMoney } from '../calcolo-iva/iva';
import { BEV_DICTIONARIES } from './break-even-calculator.i18n';
import { SHARE_SCHEMA } from './break-even-calculator.share';
import { BreakEvenInput, BreakEvenOutcome, CHART, chartGeometry, computeBreakEven, levels, parseCents, parseUnits } from './break-even-calculator';

@Component({
  selector: 'app-break-even-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './break-even-calculator.page.html',
  styleUrl: './break-even-calculator.page.scss',
})
export class BreakEvenCalculatorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly chartSize = CHART;

  protected readonly fixedText = signal('');
  protected readonly priceText = signal('');
  protected readonly variableText = signal('');
  protected readonly targetText = signal('');
  protected readonly expectedText = signal('');

  private readonly fixed = computed(() => parseCents(this.fixedText(), this.i18n.lang()));
  private readonly price = computed(() => parseCents(this.priceText(), this.i18n.lang()));
  private readonly variable = computed(() => parseCents(this.variableText(), this.i18n.lang()));
  private readonly target = computed(() => parseCents(this.targetText(), this.i18n.lang()));
  private readonly expected = computed(() => parseUnits(this.expectedText(), this.i18n.lang()));

  protected readonly fixedError = computed(() => this.filled(this.fixedText()) && this.fixed() === null);
  protected readonly priceError = computed(() => this.filled(this.priceText()) && this.price() === null);
  protected readonly variableError = computed(() => this.filled(this.variableText()) && this.variable() === null);
  protected readonly targetError = computed(() => this.filled(this.targetText()) && this.target() === null);
  protected readonly expectedError = computed(() => this.filled(this.expectedText()) && this.expected() === null);

  /** null finché i tre dati obbligatori non sono validi (o un dato facoltativo è sbagliato). */
  private readonly input = computed<BreakEvenInput | null>(() => {
    const fixed = this.fixed();
    const price = this.price();
    const variable = this.variable();
    if (fixed === null || price === null || variable === null || this.targetError() || this.expectedError()) return null;
    return { fixed, price, variable, target: this.target(), expected: this.expected() };
  });
  private readonly outcome = computed<BreakEvenOutcome | null>(() => {
    const i = this.input();
    return i && computeBreakEven(i);
  });
  protected readonly result = computed(() => {
    const o = this.outcome();
    return o?.ok ? o.result : null;
  });
  protected readonly problem = computed(() => {
    const o = this.outcome();
    return o && !o.ok ? o.error : null;
  });
  protected readonly chart = computed(() => {
    const i = this.input();
    const r = this.result();
    return i && r ? chartGeometry(i, r) : null;
  });
  protected readonly rows = computed(() => {
    const i = this.input();
    const r = this.result();
    return i && r ? levels(i, r) : [];
  });

  protected readonly summary = computed(() => {
    const r = this.result();
    if (!r) return '';
    const t = (k: string) => this.i18n.t('bev.' + k);
    const lines = [
      `${t('margin')}: ${this.money(r.margin)} € (${this.pct(r.marginPct)})`,
      `${t('units')}: ${this.num(r.breakEven.units)}`,
      `${t('revenue')}: ${this.money(r.breakEven.revenue)} €`,
    ];
    if (r.target) lines.push(`${t('targetUnits')}: ${this.num(r.target.units)} (${this.money(r.target.revenue)} €)`);
    if (r.expected) lines.push(`${t('safety')}: ${this.num(r.expected.safetyUnits)} (${this.money(r.expected.safetyRevenue)} €)`);
    return lines.join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    fixedText: this.fixedText,
    priceText: this.priceText,
    variableText: this.variableText,
    targetText: this.targetText,
    expectedText: this.expectedText,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(BEV_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  protected clear(): void {
    for (const s of Object.values(this.shared)) s.set('');
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.i18n.locale());
  }

  protected num(n: number): string {
    return formatNumber(n, this.i18n.lang(), 2);
  }

  protected pct(n: number): string {
    return formatNumber(n, this.i18n.lang(), 2) + '%';
  }

  private filled(text: string): boolean {
    return text.trim() !== '';
  }
}
