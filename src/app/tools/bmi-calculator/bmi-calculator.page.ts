// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { parseDecimal, formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  GOALS, computeBmi, computeEnergy, feetInchesToCm, isMinor, isValidAge, lbToKg, round1,
  type Activity, type Goal, type Sex,
} from './bmi-calculator';
import { BMI_DICTIONARIES } from './bmi-calculator.i18n';
import { SHARE_SCHEMA } from './bmi-calculator.share';

type Unit = 'metric' | 'imperial';

const KG_TO_LB = 1 / 0.45359237;
const ACTIVITIES: Activity[] = ['sedentary', 'light', 'moderate', 'active', 'veryActive'];

@Component({
  selector: 'app-bmi-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bmi-calculator.page.html',
  styleUrl: './bmi-calculator.page.scss',
})
export class BmiCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly unit = signal<Unit>('metric');
  protected readonly units = computed<SegmentOption<Unit>[]>(() => [
    { value: 'metric', label: this.i18n.t('bmi.unit.metric') },
    { value: 'imperial', label: this.i18n.t('bmi.unit.imperial') },
  ]);
  protected readonly weight = signal('70');
  protected readonly height = signal('175');
  protected readonly feet = signal('5');
  protected readonly inches = signal('9');
  protected readonly sex = signal<Sex>('m');
  protected readonly sexes = computed<SegmentOption<Sex>[]>(() => [
    { value: 'm', label: this.i18n.t('bmi.sex.m') },
    { value: 'f', label: this.i18n.t('bmi.sex.f') },
  ]);
  protected readonly age = signal('30');
  protected readonly activity = signal<Activity>('light');
  protected readonly activities = ACTIVITIES;
  protected readonly goals = GOALS;

  private num(text: string): number {
    return parseDecimal(text, this.i18n.lang()) ?? NaN;
  }

  private readonly weightKg = computed(() => {
    const w = this.num(this.weight());
    return this.unit() === 'metric' ? w : lbToKg(w);
  });
  private readonly heightCm = computed(() =>
    this.unit() === 'metric' ? this.num(this.height()) : (feetInchesToCm(this.num(this.feet()), this.num(this.inches())) ?? NaN),
  );
  private readonly ageNum = computed(() => this.num(this.age()));

  private readonly bmi = computed(() => computeBmi(this.weightKg(), this.heightCm()));
  protected readonly minor = computed(() => isMinor(this.ageNum()));
  protected readonly ageError = computed(() => !isValidAge(this.ageNum()));
  protected readonly weightError = computed(() => {
    const b = this.bmi();
    return !b.ok && b.error === 'weight';
  });
  protected readonly heightError = computed(() => {
    const b = this.bmi();
    return !b.ok && b.error === 'height';
  });

  /** Risultato del BMI già formattato (null se peso o altezza non sono validi). */
  protected readonly bmiView = computed(() => {
    const b = this.bmi();
    if (!b.ok) return null;
    const lang = this.i18n.lang();
    const imp = this.unit() === 'imperial';
    const conv = (kg: number) => (imp ? round1(kg * KG_TO_LB) : kg);
    return {
      value: formatNumber(b.bmi, lang, 1),
      cls: b.cls,
      range: `${formatNumber(conv(b.minKg), lang, 1)} – ${formatNumber(conv(b.maxKg), lang, 1)} ${imp ? 'lb' : 'kg'}`,
    };
  });

  /** Fabbisogno calorico formattato (null se i dati non bastano o l'età è sotto i 18 anni). */
  protected readonly energyView = computed(() => {
    const e = computeEnergy(this.weightKg(), this.heightCm(), this.ageNum(), this.sex(), this.activity());
    if (!e.ok) return null;
    const lang = this.i18n.lang();
    const f = (n: number) => formatNumber(n, lang, 0);
    return {
      bmr: f(e.value.bmr),
      tdee: f(e.value.tdee),
      goals: GOALS.map((g) => ({ goal: g, kcal: f(e.value.goals[g]) })),
    };
  });

  protected readonly copyText = computed(() => {
    const b = this.bmiView();
    if (!b) return '';
    const t = (k: string) => this.i18n.t(k);
    const lines = [`${t('bmi.bmi')}: ${b.value} (${t('bmi.class.' + b.cls)})`, `${t('bmi.range')}: ${b.range}`];
    const e = this.energyView();
    if (e) {
      lines.push(`${t('bmi.bmr')}: ${e.bmr} kcal`, `${t('bmi.tdee')}: ${e.tdee} kcal`);
      for (const g of e.goals) lines.push(`${t('bmi.goal.' + g.goal)}: ${g.kcal} kcal`);
    }
    return lines.join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    unit: this.unit, weight: this.weight, height: this.height, feet: this.feet, inches: this.inches,
    sex: this.sex, age: this.age, activity: this.activity,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(BMI_DICTIONARIES);
  }

  /** Cambio di unità: converte i valori già inseriti (se validi) invece di lasciarli com'erano. */
  protected setUnit(u: Unit): void {
    if (u === this.unit()) return;
    const kg = this.weightKg();
    const cm = this.heightCm();
    const lang = this.i18n.lang();
    this.unit.set(u);
    if (u === 'imperial') {
      if (Number.isFinite(kg)) this.weight.set(formatNumber(round1(kg * KG_TO_LB), lang, 1));
      if (Number.isFinite(cm)) {
        const totalIn = Math.round(cm / 2.54);
        this.feet.set(String(Math.floor(totalIn / 12)));
        this.inches.set(String(totalIn % 12));
      }
    } else {
      if (Number.isFinite(kg)) this.weight.set(formatNumber(round1(kg), lang, 1));
      if (Number.isFinite(cm)) this.height.set(String(Math.round(cm)));
    }
  }

  protected goalKey(g: Goal): string {
    return 'bmi.goal.' + g;
  }
}
