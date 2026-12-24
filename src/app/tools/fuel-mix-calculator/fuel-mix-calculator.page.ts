// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  RATIO_PRESETS, correctMix, diluteByPercent, diluteByRatio, solveMix, validRatio, validVolume,
  type Convention, type Dilution, type Unknown,
} from './fuel-mix-calculator';
import { FMX_DICTIONARIES } from './fuel-mix-calculator.i18n';
import { SHARE_SCHEMA } from './fuel-mix-calculator.share';

type Mode = 'mix' | 'fix' | 'ratio' | 'percent';
type FieldId = 'fuel' | 'oil' | 'ratio' | 'current' | 'total' | 'parts' | 'from' | 'to';

interface Item {
  id: string;
  label: string;
  value: string;
}

interface Outcome {
  /** Chiave del campo sbagliato, per aria-invalid. */
  invalid: FieldId | null;
  error: string;
  items: Item[];
  note: string;
}

const EMPTY: Outcome = { invalid: null, error: '', items: [], note: '' };

@Component({
  selector: 'app-fuel-mix-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fuel-mix-calculator.page.html',
  styleUrl: './fuel-mix-calculator.page.scss',
})
export class FuelMixCalculatorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly presets = RATIO_PRESETS;
  protected readonly unknowns: readonly Unknown[] = ['oil', 'fuel', 'ratio'];
  protected readonly conventions: readonly Convention[] = ['parts', 'total'];

  protected readonly mode = signal<Mode>('mix');
  protected readonly unknown = signal<Unknown>('oil');
  protected readonly convention = signal<Convention>('parts');
  private readonly fuel = signal('5');
  private readonly oil = signal('100');
  private readonly ratio = signal('50');
  private readonly current = signal('25');
  private readonly total = signal('10');
  private readonly parts = signal('10');
  private readonly from = signal('100');
  private readonly to = signal('10');
  protected readonly values: Record<FieldId, WritableSignal<string>> = {
    fuel: this.fuel, oil: this.oil, ratio: this.ratio, current: this.current,
    total: this.total, parts: this.parts, from: this.from, to: this.to,
  };

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'mix', label: this.i18n.t('fmx.mode.mix') },
    { value: 'fix', label: this.i18n.t('fmx.mode.fix') },
    { value: 'ratio', label: this.i18n.t('fmx.mode.ratio') },
    { value: 'percent', label: this.i18n.t('fmx.mode.percent') },
  ]);

  /** Campi mostrati, in ordine. */
  protected readonly fields = computed<FieldId[]>(() => {
    switch (this.mode()) {
      case 'mix':
        return ({ oil: ['fuel', 'ratio'], fuel: ['oil', 'ratio'], ratio: ['fuel', 'oil'] } as const)[this.unknown()].slice();
      case 'fix':
        return ['fuel', 'current', 'ratio'];
      case 'ratio':
        return ['total', 'parts'];
      case 'percent':
        return ['total', 'from', 'to'];
    }
  });

  protected readonly result = computed<Outcome>(() => {
    const fields = this.fields();
    // un campo vuoto non è un errore, tranne il rapporto attuale (vuoto = benzina senza olio)
    if (fields.some((f) => f !== 'current' && !this.values[f]().trim())) return EMPTY;
    switch (this.mode()) {
      case 'mix':
        return this.mix();
      case 'fix':
        return this.fix();
      case 'ratio': {
        const total = this.read('total');
        const parts = this.read('parts');
        if (!validVolume(total)) return this.fail('total', 'volume');
        const d = diluteByRatio(total, parts, this.convention());
        return d ? this.dilution(d) : this.fail('parts', 'ratio');
      }
      case 'percent': {
        const total = this.read('total');
        const from = this.read('from');
        if (!validVolume(total)) return this.fail('total', 'volume');
        if (!(from > 0 && from <= 100)) return this.fail('from', 'percent');
        const d = diluteByPercent(total, from, this.read('to'));
        return d ? this.dilution(d) : this.fail('to', 'target');
      }
    }
  });

  protected readonly copyText = computed(() => this.result().items.map((i) => i.label + ': ' + i.value).join('\n'));

  /** Olio per le taniche più comuni al rapporto scelto. */
  protected readonly table = computed(() => {
    const ratio = this.read('ratio');
    if (!validRatio(ratio)) return [];
    return [1, 2, 5, 10, 20, 25].map((litres) => ({ litres, oil: this.millilitres(litres / ratio) }));
  });
  protected readonly tableRatio = computed(() => this.num(this.read('ratio'), 2));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, unknown: this.unknown, convention: this.convention, fuel: this.fuel, oil: this.oil, ratio: this.ratio,
    current: this.current, total: this.total, parts: this.parts, from: this.from, to: this.to,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(FMX_DICTIONARIES);
  }

  protected clear(): void {
    for (const field of this.fields()) this.values[field].set('');
  }

  /** NaN se il testo non è un numero. */
  private read(field: FieldId): number {
    return parseDecimal(this.values[field](), this.i18n.lang()) ?? NaN;
  }

  private num(n: number, decimals: number): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private litres(n: number): string {
    return this.num(n, 3) + ' l';
  }

  private millilitres(litres: number): string {
    return this.num(litres * 1000, 1) + ' ml';
  }

  private fail(field: FieldId, key: string): Outcome {
    return { ...EMPTY, invalid: field, error: this.i18n.t('fmx.err.' + key) };
  }

  private outcome(pairs: [string, string][], note = ''): Outcome {
    return { ...EMPTY, note, items: pairs.map(([id, value]) => ({ id, value, label: this.i18n.t('fmx.out.' + id) })) };
  }

  private mix(): Outcome {
    const unknown = this.unknown();
    const fuel = this.read('fuel');
    // l'olio si scrive in millilitri
    const oil = this.read('oil') / 1000;
    const ratio = this.read('ratio');
    if (unknown !== 'fuel' && !validVolume(fuel)) return this.fail('fuel', 'volume');
    if (unknown !== 'oil' && !validVolume(oil)) return this.fail('oil', 'oil');
    if (unknown !== 'ratio' && !validRatio(ratio)) return this.fail('ratio', 'ratio');
    const m = solveMix(unknown, { fuel, oil, ratio });
    if (!m) return this.fail('oil', 'result');
    return this.outcome([
      ['oil', this.millilitres(m.oil)],
      ['fuel', this.litres(m.fuel)],
      ['ratio', '1:' + this.num(m.ratio, 1)],
      ['percent', this.num(100 / m.ratio, 2) + '%'],
      ['total', this.litres(m.fuel + m.oil)],
    ]);
  }

  private fix(): Outcome {
    const fuel = this.read('fuel');
    const text = this.values.current().trim();
    // vuoto o zero: nel serbatoio c'è solo benzina
    const current = !text || this.read('current') === 0 ? null : this.read('current');
    const target = this.read('ratio');
    if (!validVolume(fuel)) return this.fail('fuel', 'volume');
    if (current !== null && !validRatio(current)) return this.fail('current', 'ratio');
    const c = correctMix(fuel, current, target);
    if (!c) return this.fail('ratio', 'ratio');
    const action: [string, string][] =
      c.add === 'oil' ? [['addOil', this.millilitres(c.amount)]] : c.add === 'fuel' ? [['addFuel', this.litres(c.amount)]] : [];
    return this.outcome(
      [...action, ['fuel', this.litres(c.fuel)], ['oil', this.millilitres(c.oil)], ['total', this.litres(c.fuel + c.oil)]],
      c.add === 'none' ? this.i18n.t('fmx.ok') : '',
    );
  }

  private dilution(d: Dilution): Outcome {
    // sotto il litro si leggono meglio i millilitri
    const amount = (n: number): string => (n < 1 ? this.millilitres(n) : this.litres(n));
    return this.outcome([
      ['concentrate', amount(d.concentrate)],
      ['water', amount(d.water)],
      ['share', this.num(d.percent, 2) + '%'],
    ]);
  }
}
