// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { TRZ_DICTIONARIES } from './training-zones.i18n';
import { SHARE_SCHEMA } from './training-zones.share';
import {
  LOAD_STEPS, REPS_RELIABLE, computeRm, computeZones, loadTable,
  type HrFormula, type RmFormula, type ZoneMethod,
} from './training-zones';

type Mode = 'heart' | 'rm';

@Component({
  selector: 'app-training-zones',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './training-zones.page.html',
  styleUrl: './training-zones.page.scss',
})
export class TrainingZonesPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('heart');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'heart', label: this.i18n.t('trz.mode.heart') },
    { value: 'rm', label: this.i18n.t('trz.mode.rm') },
  ]);

  // --- frequenza cardiaca ---
  protected readonly ageText = signal('');
  protected readonly maxText = signal('');
  protected readonly restText = signal('');
  protected readonly formula = signal<HrFormula>('tanaka');
  protected readonly method = signal<ZoneMethod>('max');
  protected readonly methods = computed<SegmentOption<ZoneMethod>[]>(() => [
    { value: 'max', label: this.i18n.t('trz.method.max') },
    { value: 'karvonen', label: this.i18n.t('trz.method.karvonen') },
  ]);
  private readonly hr = computed(() =>
    computeZones({
      age: this.num(this.ageText()),
      maxHr: this.num(this.maxText()),
      restHr: this.num(this.restText()),
      formula: this.formula(),
      method: this.method(),
    }),
  );
  protected readonly zones = computed(() => {
    const r = this.hr();
    return r?.ok ? r : null;
  });
  protected readonly hrError = computed(() => {
    const r = this.hr();
    return r && !r.ok ? r.error : null;
  });
  protected readonly zonesText = computed(() =>
    (this.zones()?.zones ?? [])
      .map((z) => `Z${z.n}\t${this.i18n.t('trz.zone.' + z.n)}\t${z.lowPct}-${z.highPct}%\t${z.from}-${z.to} bpm`)
      .join('\n'),
  );

  // --- massimale ---
  protected readonly weightText = signal('');
  protected readonly repsText = signal('');
  protected readonly unit = signal<'kg' | 'lb'>('kg');
  protected readonly units: SegmentOption<'kg' | 'lb'>[] = [
    { value: 'kg', label: 'kg' },
    { value: 'lb', label: 'lb' },
  ];
  protected readonly rmFormula = signal<RmFormula>('avg');
  protected readonly step = signal(2.5);
  protected readonly steps = LOAD_STEPS;
  private readonly rmOutcome = computed(() => computeRm(this.num(this.weightText()), this.num(this.repsText()), this.rmFormula()));
  protected readonly rm = computed(() => {
    const r = this.rmOutcome();
    return r?.ok ? r : null;
  });
  protected readonly rmError = computed(() => {
    const r = this.rmOutcome();
    return r && !r.ok ? r.error : null;
  });
  protected readonly lowReliability = computed(() => (this.rm()?.reps ?? 0) > REPS_RELIABLE);
  protected readonly loads = computed(() => {
    const r = this.rm();
    return r ? loadTable(r.chosen, this.step()) : [];
  });
  protected readonly loadsText = computed(() =>
    this.loads()
      .map((l) => `${l.pct}%\t${this.fmt(l.rounded)} ${this.unit()}`)
      .join('\n'),
  );

  // --- link di condivisione ---
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode,
    ageText: this.ageText,
    maxText: this.maxText,
    restText: this.restText,
    formula: this.formula,
    method: this.method,
    weightText: this.weightText,
    repsText: this.repsText,
    unit: this.unit,
    rmFormula: this.rmFormula,
    step: this.step,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(TRZ_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  /** Svuota i campi del calcolo visibile. */
  protected clear(): void {
    const fields = this.mode() === 'heart' ? [this.ageText, this.maxText, this.restText] : [this.weightText, this.repsText];
    for (const f of fields) f.set('');
  }

  protected setFormula(v: string): void {
    this.formula.set(v === 'fox' ? 'fox' : 'tanaka');
  }
  protected setRmFormula(v: string): void {
    this.rmFormula.set(v === 'epley' || v === 'brzycki' ? v : 'avg');
  }
  protected setStep(v: string): void {
    this.step.set(Number(v));
  }

  /** Peso con al massimo un decimale, nel formato della lingua. */
  protected fmt(n: number): string {
    return formatNumber(n, this.i18n.lang(), 1);
  }

  /** Campo vuoto = null; testo non numerico = NaN. */
  private num(text: string): number | null {
    return text.trim() === '' ? null : (parseDecimal(text, this.i18n.lang()) ?? NaN);
  }
}
