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
import {
  type BandCount, type BandRole, type Color, type Series, SERIES, TEMPCO, TEMPCO_COLORS, TOLERANCE, TOLERANCE_COLORS,
  bandRoles, colorsFor, decodeBands, decodeSmd, divider, encodeBands, formatSI, inParallel, inSeries, ledResistor,
  nearestStandard, parseList, parseSI, solveOhm,
} from './resistor-ohm-calculator';
import { ROC_DICTIONARIES } from './resistor-ohm-calculator.i18n';
import { MODES, type Mode, SHARE_SCHEMA } from './resistor-ohm-calculator.share';

/** Colori veri delle bande: sono il dato, uguali nei due temi. */
const PAINT: Record<Color, string> = {
  black: '#111111', brown: '#7b3f1d', red: '#d62020', orange: '#f57c00', yellow: '#f5d90a', green: '#1f8a3b',
  blue: '#1d5fd1', violet: '#8a3fbf', grey: '#8c8c8c', white: '#ffffff', gold: '#c9a227', silver: '#c4c8cc', none: 'transparent',
};

interface Row {
  label: string;
  value: string;
}

/** Cosa mostra il riquadro del risultato. */
type Output =
  | { state: 'empty' }
  | { state: 'error'; message: string }
  | { state: 'ok'; rows: Row[]; bands?: Color[]; note?: string };

const DEFAULT_BANDS: string[] = ['yellow', 'violet', 'red', 'gold'];

@Component({
  selector: 'app-resistor-ohm-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './resistor-ohm-calculator.page.html',
  styleUrl: './resistor-ohm-calculator.page.scss',
})
export class ResistorOhmCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('colors');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((m) => ({ value: m, label: this.i18n.t('roc.mode.' + m) })));

  protected readonly counts: BandCount[] = [4, 5, 6];
  protected readonly count = signal<number>(4);
  protected readonly bands = signal<string[]>(DEFAULT_BANDS);
  protected readonly value = signal('');
  protected readonly tolerance = signal<string>('gold');
  protected readonly tempco = signal<string>('brown');
  protected readonly toleranceColors = TOLERANCE_COLORS;
  protected readonly tempcoColors = TEMPCO_COLORS;
  protected readonly smd = signal('');
  protected readonly v = signal('');
  protected readonly i = signal('');
  protected readonly r = signal('');
  protected readonly p = signal('');
  protected readonly ohmFields = [
    { id: 'v', signal: this.v },
    { id: 'i', signal: this.i },
    { id: 'r', signal: this.r },
    { id: 'p', signal: this.p },
  ];
  protected readonly list = signal('');
  protected readonly vin = signal('');
  protected readonly r1 = signal('');
  protected readonly r2 = signal('');
  protected readonly target = signal('');
  protected readonly series = signal<string>('E24');
  protected readonly seriesNames: Series[] = ['E12', 'E24', 'E96'];
  protected readonly supply = signal('');
  protected readonly forward = signal('');
  protected readonly current = signal('');
  protected readonly leds = signal('1');

  /** Bande da mostrare come menu: ruolo, colori ammessi e scelta attuale (ripiegata su una valida). */
  protected readonly bandFields = computed(() => {
    const bands = this.bands();
    return bandRoles(this.count() as BandCount).map((role, index) => {
      const options = colorsFor(role);
      const chosen = bands[index] as Color;
      return { index, role, options, color: options.includes(chosen) ? chosen : this.fallback(role) };
    });
  });

  protected readonly seriesValues = computed(() =>
    SERIES[this.series() as Series].map((n) => formatNumber(n / 100, this.i18n.lang())).join('  '),
  );

  protected readonly output = computed<Output>(() => {
    switch (this.mode()) {
      case 'colors':
        return this.fromColors();
      case 'reverse':
        return this.toColors();
      case 'smd':
        return this.fromSmd();
      case 'ohm':
        return this.ohm();
      case 'combine':
        return this.combine();
      case 'divider':
        return this.split();
      case 'series':
        return this.standard();
      case 'led':
        return this.led();
    }
  });

  protected readonly copyText = computed(() => {
    const o = this.output();
    return o.state === 'ok' ? o.rows.map((row) => `${row.label}: ${row.value}`).join('\n') : '';
  });

  // Link di condivisione: impostazioni e valori digitati, nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, count: this.count, bands: this.bands, value: this.value, tolerance: this.tolerance, tempco: this.tempco,
    smd: this.smd, v: this.v, i: this.i, r: this.r, p: this.p, list: this.list, vin: this.vin, r1: this.r1, r2: this.r2,
    target: this.target, series: this.series, supply: this.supply, forward: this.forward, current: this.current, leds: this.leds,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(ROC_DICTIONARIES);
  }

  protected paint(color: string): string {
    return PAINT[color as Color];
  }

  /** Posizione della banda nel disegno (le ultime, tolleranza e coefficiente, un po' staccate). */
  protected bandX(index: number, total: number): number {
    const digits = total === 4 ? 3 : 4;
    return 66 + index * 26 + (index >= digits ? 18 : 0);
  }

  protected optionLabel(role: BandRole, color: Color): string {
    const lang = this.i18n.lang();
    const name = this.i18n.t('roc.color.' + color);
    if (role === 'tolerance') return `${name} (±${formatNumber(TOLERANCE[color]!, lang)}%)`;
    if (role === 'tempco') return `${name} (${TEMPCO[color]} ppm/K)`;
    if (role === 'multiplier') {
      const factor = 10 ** (colorsFor(role).indexOf(color) - 2);
      return `${name} (×${factor < 1 ? formatNumber(factor, lang) : formatSI(factor, '', lang).trim()})`;
    }
    return `${name} (${colorsFor(role).indexOf(color)})`;
  }

  protected setBand(index: number, color: string): void {
    const next = this.bandFields().map((f) => f.color as string);
    next[index] = color;
    this.bands.set(next);
  }

  protected setCount(n: number): void {
    const old = this.bandFields().map((f) => f.color);
    const digits = this.count() === 4 ? 2 : 3;
    const value = old.slice(0, digits);
    const [multiplier, tolerance, tempco = 'brown' as Color] = old.slice(digits);
    // cambiando il numero di cifre il moltiplicatore resta quello scelto: la terza cifra nuova è nera
    const wanted = n === 4 ? 2 : 3;
    const nextDigits = wanted > digits ? [...value, 'black' as Color] : value.slice(0, wanted);
    this.count.set(n);
    this.bands.set([...nextDigits, multiplier, tolerance, ...(n === 6 ? [tempco] : [])]);
  }

  protected clear(): void {
    this.count.set(4);
    this.bands.set(DEFAULT_BANDS);
    this.tolerance.set('gold');
    this.tempco.set('brown');
    this.series.set('E24');
    this.leds.set('1');
    for (const s of [this.value, this.smd, this.v, this.i, this.r, this.p, this.list, this.vin, this.r1, this.r2,
      this.target, this.supply, this.forward, this.current]) {
      s.set('');
    }
  }

  private fallback(role: BandRole): Color {
    if (role === 'multiplier') return 'black';
    if (role === 'tolerance') return 'gold';
    return role === 'tempco' ? 'brown' : 'black';
  }

  private row(key: string, value: string): Row {
    return { label: this.i18n.t('roc.out.' + key), value };
  }

  private fail(key: string): Output {
    return { state: 'error', message: this.i18n.t('roc.err.' + key) };
  }

  private si(value: number, unit: string): string {
    return formatSI(value, unit, this.i18n.lang());
  }

  private parse(text: string): number | null {
    return parseSI(text, this.i18n.lang());
  }

  private fromColors(): Output {
    const d = decodeBands(this.bandFields().map((f) => f.color));
    if (!d) return this.fail('value');
    const rows = [
      this.row('resistance', this.si(d.ohms, 'Ω')),
      this.row('tolerance', `±${formatNumber(d.tolerance, this.i18n.lang())}%`),
      this.row('range', `${this.si(d.min, 'Ω')} – ${this.si(d.max, 'Ω')}`),
    ];
    if (d.tempco !== null) rows.push(this.row('tempco', `${d.tempco} ppm/K`));
    return { state: 'ok', rows, bands: this.bandFields().map((f) => f.color) };
  }

  private toColors(): Output {
    if (!this.value().trim()) return { state: 'empty' };
    const ohms = this.parse(this.value());
    if (ohms === null) return this.fail('value');
    const r = encodeBands(ohms, this.count() as BandCount, this.tolerance() as Color, this.tempco() as Color);
    if (!r.ok) return this.fail(r.error);
    return {
      state: 'ok',
      bands: r.colors,
      rows: [
        this.row('resistance', this.si(ohms, 'Ω')),
        this.row('colors', r.colors.map((c) => this.i18n.t('roc.color.' + c)).join(', ')),
      ],
    };
  }

  private fromSmd(): Output {
    if (!this.smd().trim()) return { state: 'empty' };
    const s = decodeSmd(this.smd());
    if (!s) return this.fail('smd');
    return {
      state: 'ok',
      rows: [this.row('resistance', this.si(s.ohms, 'Ω')), this.row('kind', this.i18n.t('roc.smd.' + s.kind))],
      note: s.alt === undefined ? undefined : this.i18n.t('roc.smd.alt', { value: this.si(s.alt, 'Ω') }),
    };
  }

  private ohm(): Output {
    const texts = this.ohmFields.map((f) => f.signal().trim());
    const filled = texts.filter((t) => t !== '').length;
    if (filled === 0) return { state: 'empty' };
    if (filled !== 2) return this.fail('two');
    const [v, i, r, p] = texts.map((t) => (t === '' ? null : (this.parse(t) ?? NaN)));
    const o = solveOhm({ v, i, r, p });
    if (!o) return this.fail('positive');
    return {
      state: 'ok',
      rows: [
        this.row('voltage', this.si(o.v, 'V')),
        this.row('current', this.si(o.i, 'A')),
        this.row('resistance', this.si(o.r, 'Ω')),
        this.row('power', this.si(o.p, 'W')),
      ],
    };
  }

  private combine(): Output {
    if (!this.list().trim()) return { state: 'empty' };
    const values = parseList(this.list(), this.i18n.lang());
    if (!values) return this.fail('list');
    return {
      state: 'ok',
      rows: [
        this.row('count', String(values.length)),
        this.row('series', this.si(inSeries(values), 'Ω')),
        this.row('parallel', this.si(inParallel(values), 'Ω')),
      ],
    };
  }

  private split(): Output {
    const texts = [this.vin(), this.r1(), this.r2()].map((t) => t.trim());
    if (texts.some((t) => t === '')) return { state: 'empty' };
    const [vin, r1, r2] = texts.map((t) => this.parse(t) ?? NaN);
    const d = divider(vin, r1, r2);
    if (!d) return this.fail('divider');
    return {
      state: 'ok',
      rows: [
        this.row('vout', this.si(d.vout, 'V')),
        this.row('current', this.si(d.i, 'A')),
        this.row('p1', this.si(d.p1, 'W')),
        this.row('p2', this.si(d.p2, 'W')),
      ],
    };
  }

  private standard(): Output {
    if (!this.target().trim()) return { state: 'empty' };
    const value = this.parse(this.target());
    const n = value === null ? null : nearestStandard(value, this.series() as Series);
    if (!n) return this.fail('standard');
    const error = formatNumber(n.error, this.i18n.lang(), 2);
    return {
      state: 'ok',
      rows: [
        this.row('nearest', this.si(n.nearest, 'Ω')),
        this.row('error', `${n.error > 0 && error !== '0' ? '+' : ''}${error}%`),
        this.row('below', this.si(n.below, 'Ω')),
        this.row('above', this.si(n.above, 'Ω')),
      ],
    };
  }

  private led(): Output {
    const texts = [this.supply(), this.forward(), this.current()].map((t) => t.trim());
    if (texts.some((t) => t === '')) return { state: 'empty' };
    const [supply, forward] = texts.slice(0, 2).map((t) => this.parse(t) ?? NaN);
    const mA = parseDecimal(texts[2], this.i18n.lang()) ?? NaN;
    const r = ledResistor(supply, forward, mA / 1000, Number(this.leds().trim()));
    if (!r.ok) return this.fail('led.' + r.error);
    const { led } = r;
    return {
      state: 'ok',
      rows: [
        this.row('led.standard', this.si(led.standard, 'Ω')),
        this.row('led.exact', this.si(led.exact, 'Ω')),
        this.row('led.current', this.si(led.current, 'A')),
        this.row('power', this.si(led.power, 'W')),
        this.row('led.rating', led.rating === null ? this.i18n.t('roc.led.over') : this.si(led.rating, 'W')),
      ],
    };
  }
}
