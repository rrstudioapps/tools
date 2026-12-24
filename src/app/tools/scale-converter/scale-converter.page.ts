// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SCV_DICTIONARIES } from './scale-converter.i18n';
import { SHARE_SCHEMA } from './scale-converter.share';
import {
  DIMENSIONS, Dimension, Direction, PRESETS, allUnits, convert, formatValue, nearestPreset, parseMeasure, parseScale, pickUnit, readableLength,
  scaleFromMeasures, scaleLabel, unitSymbol, unitsOf,
} from './scale-converter';

type Mode = 'convert' | 'find';

@Component({
  selector: 'app-scale-converter',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scale-converter.page.html',
  styleUrl: './scale-converter.page.scss',
})
export class ScaleConverterPage {
  protected readonly i18n = inject(I18nService);
  protected readonly symbol = unitSymbol;
  protected readonly lengthUnits = unitsOf('length');

  protected readonly mode = signal<Mode>('convert');
  protected readonly dimension = signal<Dimension>('length');
  protected readonly direction = signal<Direction>('toScale');
  protected readonly scaleText = signal('1:87');
  protected readonly valueText = signal('');
  protected readonly fromUnit = signal('');
  protected readonly toUnit = signal('');
  protected readonly realText = signal('');
  protected readonly realUnit = signal('m');
  protected readonly modelText = signal('');
  protected readonly modelUnit = signal('cm');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['convert', 'find'] as const).map((value) => ({ value, label: this.i18n.t('scv.mode.' + value) })),
  );
  protected readonly dimensions = computed<SegmentOption<Dimension>[]>(() =>
    DIMENSIONS.map((value) => ({ value, label: this.i18n.t('scv.dim.' + value) })),
  );
  protected readonly directions = computed<SegmentOption<Direction>[]>(() =>
    (['toScale', 'toReal'] as const).map((value) => ({ value, label: this.i18n.t('scv.dir.' + value) })),
  );

  protected readonly units = computed(() => unitsOf(this.dimension()));
  protected readonly from = computed(() => pickUnit(this.dimension(), this.fromUnit(), this.direction() === 'toScale' ? 'real' : 'scaled'));
  protected readonly to = computed(() => pickUnit(this.dimension(), this.toUnit(), this.direction() === 'toScale' ? 'scaled' : 'real'));

  protected readonly scale = computed(() => parseScale(this.scaleText(), this.i18n.lang()));
  private readonly value = computed(() => parseMeasure(this.valueText(), this.i18n.lang()));
  protected readonly scaleError = computed(() => this.scaleText().trim() !== '' && this.scale() === null);
  protected readonly valueError = computed(() => this.valueText().trim() !== '' && this.value() === null);

  protected readonly presets = computed(() =>
    PRESETS.map((p) => ({ n: p.n, label: scaleLabel(p.n, this.i18n.lang()) + (p.tag ? ` (${p.tag})` : '') })),
  );

  /** Cosa valgono un centimetro del modello e un metro reale alla scala scelta. */
  protected readonly reference = computed(() => {
    const n = this.scale();
    if (n === null) return null;
    return { real: this.measure(readableLength(n / 100)), scaled: this.measure(readableLength(1 / n)) };
  });

  protected readonly result = computed(() => {
    const n = this.scale();
    const v = this.value();
    if (n === null || v === null) return null;
    const dim = this.dimension();
    const dir = this.direction();
    return {
      main: this.measure({ unit: this.to(), value: convert(v, n, dim, dir, this.from(), this.to()) }),
      all: allUnits(v, n, dim, dir, this.from()).map((u) => ({ unit: u.unit, text: this.measure(u) })),
    };
  });

  protected readonly realError = computed(() => this.badMeasure(this.realText()));
  protected readonly modelError = computed(() => this.badMeasure(this.modelText()));
  protected readonly found = computed(() => {
    const lang = this.i18n.lang();
    const real = parseMeasure(this.realText(), lang);
    const model = parseMeasure(this.modelText(), lang);
    if (!real || !model) return null;
    const n = scaleFromMeasures(real, this.realUnit(), model, this.modelUnit());
    if (n === null) return null;
    const near = nearestPreset(n);
    return {
      n,
      label: scaleLabel(n, lang),
      nearest: scaleLabel(near.preset.n, lang) + (near.preset.tag ? ` (${near.preset.tag})` : ''),
      exact: Math.abs(near.deviation) < 1e-6,
      deviation: (near.deviation > 0 ? '+' : '') + formatValue(Number(near.deviation.toPrecision(3)), lang),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode,
    dimension: this.dimension,
    direction: this.direction,
    scaleText: this.scaleText,
    valueText: this.valueText,
    fromUnit: this.fromUnit,
    toUnit: this.toUnit,
    realText: this.realText,
    realUnit: this.realUnit,
    modelText: this.modelText,
    modelUnit: this.modelUnit,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(SCV_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  /** Cambiando verso, le due unità si scambiano. */
  protected setDirection(direction: Direction): void {
    if (direction === this.direction()) return;
    const from = this.from();
    const to = this.to();
    this.direction.set(direction);
    this.fromUnit.set(to);
    this.toUnit.set(from);
  }

  protected choosePreset(value: string): void {
    if (value !== '') this.scaleText.set(scaleLabel(Number(value), this.i18n.lang()));
  }

  /** Passa alla conversione con la scala appena trovata. */
  protected useFound(): void {
    const f = this.found();
    if (!f) return;
    this.scaleText.set(f.label);
    this.mode.set('convert');
  }

  protected clear(): void {
    for (const s of [this.valueText, this.fromUnit, this.toUnit, this.realText, this.modelText]) s.set('');
    this.scaleText.set('1:87');
    this.realUnit.set('m');
    this.modelUnit.set('cm');
  }

  private measure(m: { unit: string; value: number }): string {
    return `${formatValue(m.value, this.i18n.lang())} ${unitSymbol(m.unit)}`;
  }

  private badMeasure(text: string): boolean {
    if (text.trim() === '') return false;
    const n = parseMeasure(text, this.i18n.lang());
    return n === null || n === 0;
  }
}
