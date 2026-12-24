// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, type WritableSignal, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { CM_PER_IN, KG_PER_LB, LIMITS, computeBodyFat, inRange, type Field, type Sex } from './body-fat-calculator';
import { BFC_DICTIONARIES } from './body-fat-calculator.i18n';
import { SHARE_SCHEMA } from './body-fat-calculator.share';

type Unit = 'metric' | 'imperial';
type Girth = 'neck' | 'waist' | 'hip' | 'weight';

interface Row {
  id: string;
  label: string;
  value: string;
}

@Component({
  selector: 'app-body-fat-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './body-fat-calculator.page.html',
  styleUrl: './body-fat-calculator.page.scss',
})
export class BodyFatCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly unit = signal<Unit>('metric');
  protected readonly units = computed<SegmentOption<Unit>[]>(() => [
    { value: 'metric', label: this.i18n.t('bfc.unit.metric') },
    { value: 'imperial', label: this.i18n.t('bfc.unit.imperial') },
  ]);
  protected readonly sex = signal<Sex>('m');
  protected readonly sexes = computed<SegmentOption<Sex>[]>(() => [
    { value: 'm', label: this.i18n.t('bfc.sex.m') },
    { value: 'f', label: this.i18n.t('bfc.sex.f') },
  ]);
  protected readonly height = signal('178');
  protected readonly feet = signal('5');
  protected readonly inches = signal('10');
  protected readonly neck = signal('38');
  protected readonly waist = signal('85');
  protected readonly hip = signal('98');
  protected readonly weight = signal('75');

  protected readonly fields = computed<{ key: Girth; model: WritableSignal<string> }[]>(() => [
    { key: 'neck', model: this.neck },
    { key: 'waist', model: this.waist },
    { key: 'hip', model: this.hip },
    { key: 'weight', model: this.weight },
  ]);

  private num(text: string): number | null {
    return parseDecimal(text, this.i18n.lang());
  }

  /** Fattore dall'unità mostrata a quella di calcolo (cm o kg). */
  private factor(field: Field): number {
    if (this.unit() === 'metric') return 1;
    return field === 'weight' ? KG_PER_LB : CM_PER_IN;
  }

  private metric(field: Girth): number | null {
    const v = this.num({ neck: this.neck, waist: this.waist, hip: this.hip, weight: this.weight }[field]());
    return v === null ? null : v * this.factor(field);
  }

  private readonly heightCm = computed(() => {
    if (this.unit() === 'metric') return this.num(this.height()) ?? NaN;
    const ft = this.num(this.feet());
    const inch = this.inches().trim() === '' ? 0 : this.num(this.inches());
    return ft === null || inch === null || ft < 0 || inch < 0 || inch >= 12 ? NaN : (ft * 12 + inch) * CM_PER_IN;
  });

  /** Un campo vuoto non è un errore: finché manca, il riquadro del risultato dice cosa serve. */
  protected readonly heightError = computed(() => {
    const text = this.unit() === 'metric' ? this.height() : this.feet() + this.inches();
    return text.trim() === '' || inRange('height', this.heightCm()) ? '' : this.rangeError('height');
  });

  /** Messaggio d'errore di un campo. */
  protected errorOf(field: Girth): string {
    const text = { neck: this.neck, waist: this.waist, hip: this.hip, weight: this.weight }[field]();
    if (text.trim() === '') return '';
    const v = this.metric(field);
    return v !== null && inRange(field, v) ? '' : this.rangeError(field);
  }

  private rangeError(field: Field): string {
    if (field === 'height' && this.unit() === 'imperial') return this.i18n.t('bfc.err.height.imperial');
    const [min, max] = LIMITS[field];
    const f = this.factor(field);
    return this.i18n.t('bfc.err.range', {
      min: Math.ceil(min / f),
      max: Math.floor(max / f),
      unit: this.unitName(field),
    });
  }

  protected unitName(field: Field): string {
    if (this.unit() === 'metric') return field === 'weight' ? 'kg' : 'cm';
    return field === 'weight' ? 'lb' : 'in';
  }

  private readonly result = computed(() =>
    computeBodyFat({
      sex: this.sex(),
      height: this.heightCm(),
      neck: this.metric('neck') ?? NaN,
      waist: this.metric('waist') ?? NaN,
      hip: this.metric('hip'),
      weight: this.metric('weight'),
    }),
  );

  protected readonly view = computed(() => {
    const r = this.result();
    if (!r) return null;
    const lang = this.i18n.lang();
    const fmt = (v: number, digits = 1): string => formatNumber(Number(v.toFixed(digits)), lang, digits);
    const mass = (kg: number): string => `${fmt(kg / this.factor('weight'))} ${this.unitName('weight')}`;
    const rows: Row[] = [];
    const add = (id: string, value: string): void => {
      rows.push({ id, label: this.i18n.t('bfc.row.' + id), value });
    };
    if (r.fatMass !== null) add('fatMass', mass(r.fatMass));
    if (r.leanMass !== null) add('leanMass', mass(r.leanMass));
    if (r.ffmi !== null) add('ffmi', fmt(r.ffmi));
    if (r.ffmiAdjusted !== null) add('ffmiAdjusted', fmt(r.ffmiAdjusted));
    if (r.whr !== null) add('whr', fmt(r.whr, 2));
    add('whtr', fmt(r.whtr, 2));
    return { fat: r.fat === null ? null : `${fmt(r.fat)}%`, rows };
  });

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    const head = v.fat === null ? [] : [`${this.i18n.t('bfc.fat')}: ${v.fat}`];
    return [...head, ...v.rows.map((r) => `${r.label}: ${r.value}`)].join('\n');
  });

  /** Cambiando unità le misure scritte vengono convertite, non reinterpretate. */
  protected setUnit(unit: Unit): void {
    if (unit === this.unit()) return;
    const lang = this.i18n.lang();
    const toImperial = unit === 'imperial';
    const write = (model: WritableSignal<string>, factor: number): void => {
      const v = this.num(model());
      if (v !== null) model.set(formatNumber(Number((toImperial ? v / factor : v * factor).toFixed(1)), lang, 1));
    };
    const cm = this.heightCm();
    if (Number.isFinite(cm)) {
      if (toImperial) {
        const tenths = Math.round((cm / CM_PER_IN) * 10);
        this.feet.set(String(Math.floor(tenths / 120)));
        this.inches.set(formatNumber((tenths % 120) / 10, lang, 1));
      } else this.height.set(formatNumber(Number(cm.toFixed(1)), lang, 1));
    }
    for (const model of [this.neck, this.waist, this.hip]) write(model, CM_PER_IN);
    write(this.weight, KG_PER_LB);
    this.unit.set(unit);
  }

  // Link di condivisione: nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    unit: this.unit, sex: this.sex, height: this.height, feet: this.feet, inches: this.inches,
    neck: this.neck, waist: this.waist, hip: this.hip, weight: this.weight,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(BFC_DICTIONARIES);
  }

  protected clear(): void {
    for (const model of [this.height, this.feet, this.inches, this.neck, this.waist, this.hip, this.weight]) model.set('');
  }
}
