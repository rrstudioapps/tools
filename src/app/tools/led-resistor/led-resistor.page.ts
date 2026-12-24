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
import { formatSI, type Color } from '../resistor-ohm-calculator/resistor-ohm-calculator';
import { LED_COLORS, LED_PRESETS, computeLed, maxInSeries, type LedColor, type LedError, type LedSeries } from './led-resistor';
import { LDR_DICTIONARIES } from './led-resistor.i18n';
import { SHARE_SCHEMA } from './led-resistor.share';

/** Colori reali delle bande: servono al disegno, uguali in tema chiaro e scuro. */
const PAINT: Record<Color, string> = {
  black: '#111', brown: '#7a4a21', red: '#c62828', orange: '#ef6c00', yellow: '#f9d423', green: '#2e7d32', blue: '#1565c0',
  violet: '#7b1fa2', grey: '#8a8a8a', white: '#fff', gold: '#c9a227', silver: '#c0c0c0', none: 'transparent',
};

/** LED disegnati per ramo e rami disegnati: oltre, lo schema scrive quanti sono. */
const DRAWN_LEDS = 3;
const DRAWN_BRANCHES = 3;

@Component({
  selector: 'app-led-resistor',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './led-resistor.page.html',
  styleUrl: './led-resistor.page.scss',
})
export class LedResistorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly supply = signal('12');
  protected readonly color = signal<LedColor>('red');
  /** Tensione diretta scritta a mano: vale solo con il colore «altro». */
  protected readonly forward = signal('2');
  protected readonly current = signal('20');
  protected readonly series = signal('1');
  protected readonly parallel = signal('1');
  protected readonly eseries = signal<LedSeries>('E24');

  protected readonly colors = LED_COLORS;
  protected readonly eseriesOptions: SegmentOption<LedSeries>[] = [
    { value: 'E12', label: 'E12' },
    { value: 'E24', label: 'E24' },
  ];

  protected readonly forwardText = computed(() => {
    const c = this.color();
    return c === 'custom' ? this.forward() : formatNumber(LED_PRESETS[c], this.i18n.lang());
  });

  private readonly values = computed(() => {
    const lang = this.i18n.lang();
    const num = (s: string) => parseDecimal(s, lang) ?? NaN;
    const c = this.color();
    return {
      supply: num(this.supply()),
      forward: c === 'custom' ? num(this.forward()) : LED_PRESETS[c],
      current: num(this.current()) / 1000,
      series: num(this.series()),
      parallel: num(this.parallel()),
    };
  });

  protected readonly outcome = computed(() => computeLed(this.values(), this.eseries()));
  protected readonly result = computed(() => {
    const o = this.outcome();
    return o.ok ? o.result : null;
  });
  protected readonly errorKey = computed<LedError | null>(() => {
    const o = this.outcome();
    return o.ok ? null : o.error;
  });
  protected readonly errorText = computed(() => {
    const e = this.errorKey();
    if (!e) return '';
    const v = this.values();
    return this.i18n.t('ldr.err.' + e, { n: maxInSeries(v.supply, v.forward) });
  });

  protected readonly view = computed(() => {
    const r = this.result();
    if (!r) return null;
    const lang = this.i18n.lang();
    return {
      standard: formatSI(r.standard, 'Ω', lang),
      exact: formatSI(r.exact, 'Ω', lang),
      e12: formatSI(r.e12, 'Ω', lang),
      e24: formatSI(r.e24, 'Ω', lang),
      drop: formatSI(r.drop, 'V', lang),
      current: formatSI(r.current, 'A', lang),
      power: formatSI(r.power, 'W', lang),
      rating: r.rating === null ? '' : formatSI(r.rating, 'W', lang),
      totalCurrent: formatSI(r.totalCurrent, 'A', lang),
      totalPower: formatSI(r.totalPower, 'W', lang),
      efficiency: formatNumber(r.efficiency * 100, lang, 0) + '%',
      bandNames: r.bands?.map((c) => this.i18n.t('ldr.band.' + c)).join(', ') ?? '',
      bands: r.bands?.map((c, i) => ({ x: [62, 92, 122, 188][i], fill: PAINT[c] })) ?? [],
      lowMargin: r.lowMargin,
    };
  });

  /** Geometria dello schema: un ramo per riga, resistenza e poi i LED in serie. */
  protected readonly schematic = computed(() => {
    const r = this.result();
    if (!r) return null;
    const { series, parallel } = this.values();
    const leds = Math.min(series, DRAWN_LEDS);
    const rows = Math.min(parallel, DRAWN_BRANCHES);
    const ys = Array.from({ length: rows }, (_, i) => 30 + i * 56);
    return {
      height: 30 + rows * 56 + (parallel > rows ? 14 : 0),
      last: ys[rows - 1],
      ys,
      leds: Array.from({ length: leds }, (_, i) => 150 + i * 46),
      moreLeds: series > leds ? this.i18n.t('ldr.svg.series', { n: series }) : '',
      moreRows: parallel > rows ? this.i18n.t('ldr.svg.parallel', { n: parallel }) : '',
      resistor: this.view()!.standard,
      label: this.i18n.t('ldr.svg.label', { s: series, p: parallel, r: this.view()!.standard }),
    };
  });

  // Link di condivisione: le impostazioni del circuito stanno nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    supply: this.supply,
    color: this.color,
    forward: this.forward,
    current: this.current,
    series: this.series,
    parallel: this.parallel,
    eseries: this.eseries,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(LDR_DICTIONARIES);
  }

  protected setColor(value: LedColor): void {
    // passando ad «altro» si parte dalla tensione mostrata finora
    if (value === 'custom') this.forward.set(this.forwardText());
    this.color.set(value);
  }

  protected setForward(value: string): void {
    this.forward.set(value);
    this.color.set('custom');
  }

  protected reset(): void {
    this.supply.set('12');
    this.color.set('red');
    this.forward.set('2');
    this.current.set('20');
    this.series.set('1');
    this.parallel.set('1');
    this.eseries.set('E24');
  }
}
