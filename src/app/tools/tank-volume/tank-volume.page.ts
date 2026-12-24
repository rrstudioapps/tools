// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  capacity, checkShape, DIMS, FLOW_UNITS, formatDuration, IMP_GALLON_L, LENGTH_UNITS, MAY_BE_ZERO, maxLevel, SHAPES, US_GALLON_L,
  volumeAt, type Dims, type FlowUnit, type LengthUnit, type Shape,
} from './tank-volume';
import { TANK_DICTIONARIES } from './tank-volume.i18n';
import { SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './tank-volume.share';

const MAX_VALUE = 100_000;

const DEFAULTS: Record<TextField, string> = {
  length: '2', width: '1', height: '1', diameter: '1.2', bottom: '1', top: '1.5', shallow: '1', deep: '2', level: '', flow: '20',
};
/** La piscina parte da misure sue. */
const POOL_DEFAULTS: Partial<Record<TextField, string>> = { length: '8', width: '4' };

@Component({
  selector: 'app-tank-volume',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tank-volume.page.html',
  styleUrl: './tank-volume.page.scss',
})
export class TankVolumePage {
  protected readonly i18n = inject(I18nService);

  protected readonly shapes = SHAPES;
  protected readonly units = Object.keys(LENGTH_UNITS) as LengthUnit[];
  protected readonly flowUnits = Object.keys(FLOW_UNITS) as FlowUnit[];
  protected readonly shape = signal<Shape>('horizontal');
  protected readonly unit = signal<LengthUnit>('m');
  protected readonly flowUnit = signal<FlowUnit>('lmin');
  protected readonly dimKeys = computed(() => DIMS[this.shape()]);

  /** Solo i campi modificati: gli altri restano sul valore predefinito, scritto nella lingua della pagina. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const it = this.i18n.lang() === 'it';
    const pool = this.shape() === 'pool';
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) {
      const def = (pool && POOL_DEFAULTS[f]) || DEFAULTS[f];
      out[f] = this.edited()[f] ?? (it ? def.replace('.', ',') : def);
    }
    return out;
  });

  /** Misure nell'unità scelta; null se non valide. */
  private readonly raw = computed(() =>
    this.dimKeys().map((key) => {
      const n = this.num(key);
      const ok = n !== null && n <= MAX_VALUE && (MAY_BE_ZERO.includes(key) ? n >= 0 : n > 0);
      return [key, ok ? n : null] as const;
    }),
  );
  /** Misure in metri, o null se almeno una non è valida. */
  private readonly dims = computed<Dims | null>(() => {
    const k = LENGTH_UNITS[this.unit()];
    if (this.raw().some(([, n]) => n === null)) return null;
    return Object.fromEntries(this.raw().map(([key, n]) => [key, n! * k]));
  });
  private readonly shapeError = computed(() => {
    const d = this.dims();
    return d ? checkShape(this.shape(), d) : null;
  });
  /** Livello in metri; undefined se il campo è vuoto, null se non valido. */
  private readonly level = computed<number | null | undefined>(() => {
    if (this.text().level.trim() === '') return undefined;
    const n = this.num('level');
    const d = this.dims();
    if (n === null || n < 0) return null;
    const metres = n * LENGTH_UNITS[this.unit()];
    return d && !this.shapeError() && metres > maxLevel(this.shape(), d) * (1 + 1e-9) ? null : metres;
  });
  private readonly flow = computed<number | null | undefined>(() => {
    if (this.text().flow.trim() === '') return undefined;
    const n = this.num('flow');
    return n !== null && n > 0 && n <= 1e7 ? n * FLOW_UNITS[this.flowUnit()] : null;
  });
  protected readonly invalid = computed(() => {
    const out: Partial<Record<TextField, boolean>> = { level: this.level() === null, flow: this.flow() === null };
    for (const [key, n] of this.raw()) out[key] = n === null;
    return out;
  });

  /** Chiave del primo errore, o stringa vuota. */
  protected readonly error = computed(() => {
    if (!this.dims()) return 'tkv.err.dims';
    const shape = this.shapeError();
    if (shape) return 'tkv.err.' + shape;
    if (this.level() === null) return 'tkv.err.level';
    return this.flow() === null ? 'tkv.err.flow' : '';
  });

  protected readonly rows = computed(() => {
    const d = this.dims();
    if (this.error() || !d) return [];
    const fmt = (n: number, dec: number) => formatNumber(n, this.i18n.lang(), dec);
    const row = (key: string, value: string) => ({ key: 'tkv.out.' + key, value });
    const litres = capacity(this.shape(), d) * 1000;
    const rows = [
      row('litres', `${fmt(litres, 1)} l`),
      row('m3', `${fmt(litres / 1000, 3)} m³`),
      row('usgal', `${fmt(litres / US_GALLON_L, 1)} gal US`),
      row('impgal', `${fmt(litres / IMP_GALLON_L, 1)} gal UK`),
    ];
    const level = this.level();
    let filled = 0;
    if (level !== undefined && level !== null) {
      filled = volumeAt(this.shape(), d, level) * 1000;
      rows.push(
        row('atLevel', `${fmt(filled, 1)} l`),
        row('percent', `${fmt((filled / litres) * 100, 1)}%`),
        row('atLevelGal', `${fmt(filled / US_GALLON_L, 1)} gal US`),
        row('free', `${fmt(litres - filled, 1)} l`),
      );
    }
    const flow = this.flow();
    if (flow) {
      rows.push(row('fill', formatDuration(litres / flow)));
      if (level !== undefined) rows.push(row('rest', formatDuration((litres - filled) / flow)));
    }
    return rows;
  });
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t(r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = { shape: this.shape(), unit: this.unit(), flowUnit: this.flowUnit() };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(TANK_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['shape'] !== undefined) this.shape.set(data['shape'] as Shape);
    if (data['unit'] !== undefined) this.unit.set(data['unit'] as LengthUnit);
    if (data['flowUnit'] !== undefined) this.flowUnit.set(data['flowUnit'] as FlowUnit);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
  }

  protected setShape(value: string): void {
    this.shape.set(value as Shape);
  }

  protected setUnit(value: string): void {
    this.unit.set(value as LengthUnit);
  }

  protected setFlowUnit(value: string): void {
    this.flowUnit.set(value as FlowUnit);
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }

  private num(key: TextField): number | null {
    return parseDecimal(this.text()[key], this.i18n.lang());
  }
}
