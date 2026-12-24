// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { FormulaError, convert, empirical, molarMass, type Empirical, type Molar, type Quantity } from './molar-mass';
import { SHARE_SCHEMA } from './molar-mass.share';
import { MMS_DICTIONARIES } from './molar-mass.i18n';

type Mode = 'formula' | 'empirical';
type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

@Component({
  selector: 'app-molar-mass',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './molar-mass.page.html',
  styleUrl: './molar-mass.page.scss',
})
export class MolarMassPage {
  protected readonly i18n = inject(I18nService);

  protected readonly examples = ['H2O', 'C6H12O6', 'Ca(OH)2', 'CuSO4·5H2O', 'K4[Fe(CN)6]', 'SO4^2-'];
  protected readonly quantities: readonly Quantity[] = ['grams', 'moles', 'particles'];

  protected readonly mode = signal<Mode>('formula');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'formula', label: this.i18n.t('mms.mode.formula') },
    { value: 'empirical', label: this.i18n.t('mms.mode.empirical') },
  ]);
  protected readonly formula = signal('');
  protected readonly value = signal('');
  protected readonly from = signal<Quantity>('grams');
  protected readonly percents = signal('');
  protected readonly molar = signal('');

  protected readonly result = computed<Outcome<Molar> | null>(() => (this.formula().trim() ? this.attempt(() => molarMass(this.formula())) : null));
  protected readonly molarResult = computed(() => {
    const r = this.result();
    return r?.ok ? r.value : null;
  });
  protected readonly hasCobalt = computed(() => this.molarResult()?.parts.some((p) => p.element.symbol === 'Co') ?? false);

  private readonly amount = computed(() => {
    const n = parseDecimal(this.value(), this.i18n.lang());
    return n !== null && n >= 0 ? n : null;
  });
  protected readonly badValue = computed(() => this.value().trim() !== '' && this.amount() === null);
  protected readonly conversions = computed(() => {
    const m = this.molarResult();
    const n = this.amount();
    if (!m || n === null) return [];
    const r = convert(n, this.from(), m.mass);
    return this.quantities.filter((q) => q !== this.from()).map((q) => ({ key: q, text: this.quantity(r[q]) }));
  });

  private readonly molarValue = computed(() => parseDecimal(this.molar(), this.i18n.lang()));
  protected readonly badMolar = computed(() => this.molar().trim() !== '' && !((this.molarValue() ?? 0) > 0));
  protected readonly empiricalResult = computed<Outcome<Empirical> | null>(() =>
    this.percents().trim() ? this.attempt(() => empirical(this.percents(), this.molarValue())) : null,
  );

  protected readonly summary = computed(() => {
    const m = this.molarResult();
    if (!m) return '';
    return [
      `${this.formula().trim()}: ${this.num(m.mass, 3)} g/mol`,
      ...m.parts.map((p) => `${p.element.symbol}\t${this.num(p.count, 3, 0)}\t${this.num(p.mass, 3)} g/mol\t${this.num(p.percent, 2)} %`),
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    formula: this.formula().slice(0, 200),
    value: this.value().slice(0, 30),
    from: this.from(),
    percents: this.percents().slice(0, 500),
    molar: this.molar().slice(0, 30),
  });

  constructor() {
    this.i18n.register(MMS_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{ mode: Mode; formula: string; value: string; from: Quantity; percents: string; molar: string }>;
    if (s.mode) this.mode.set(s.mode);
    if (s.formula !== undefined) this.formula.set(s.formula);
    if (s.value !== undefined) this.value.set(s.value);
    if (s.from) this.from.set(s.from);
    if (s.percents !== undefined) this.percents.set(s.percents);
    if (s.molar !== undefined) this.molar.set(s.molar);
  }

  protected name(m: Molar['parts'][number]): string {
    return this.i18n.lang() === 'it' ? m.element.it : m.element.en;
  }

  protected num(n: number, max: number, min = max): string {
    return n.toLocaleString(this.i18n.locale(), { minimumFractionDigits: min, maximumFractionDigits: max });
  }

  /** Grandezze molto grandi o molto piccole in notazione scientifica. */
  private quantity(n: number): string {
    if (n !== 0 && (n >= 1e9 || n < 1e-4)) {
      const [m, e] = n.toExponential(4).split('e');
      const exp = [...String(Number(e))].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('');
      return `${this.num(Number(m), 4, 0)} × 10${exp}`;
    }
    return n.toLocaleString(this.i18n.locale(), { maximumSignificantDigits: 6 });
  }

  private attempt<T>(fn: () => T): Outcome<T> {
    try {
      return { ok: true, value: fn() };
    } catch (e) {
      if (!(e instanceof FormulaError)) throw e;
      return { ok: false, error: this.i18n.t('mms.err.' + e.code, { detail: e.detail }) };
    }
  }

  protected clear(): void {
    this.formula.set('');
    this.value.set('');
    this.percents.set('');
    this.molar.set('');
  }
}
