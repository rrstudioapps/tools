// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { bags, DIMS, mix, SHAPES, volume, type DimKey, type Shape } from './concrete-calculator';
import { CONCRETE_DICTIONARIES } from './concrete-calculator.i18n';
import { SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './concrete-calculator.share';

interface Range {
  min: number;
  max: number;
  int?: boolean;
}

interface Field extends Range {
  key: TextField;
}

/** Campi comuni a tutte le forme (quelli del sacco possono restare vuoti). */
const COMMON: readonly Field[] = [
  { key: 'count', min: 1, max: 10_000, int: true },
  { key: 'waste', min: 0, max: 100 },
];
const BAG: readonly Field[] = [
  { key: 'bagYield', min: 0.1, max: 1000 },
  { key: 'bagKg', min: 0.1, max: 2000 },
];
const MIX: readonly Field[] = [
  { key: 'cement', min: 0.1, max: 100 },
  { key: 'sand', min: 0, max: 100 },
  { key: 'gravel', min: 0, max: 100 },
  { key: 'dryFactor', min: 1, max: 3 },
  { key: 'cementDensity', min: 500, max: 2500 },
];

const DEFAULTS: Record<TextField, string> = {
  length: '4', width: '3', thickness: '10', depth: '50', sideA: '30', sideB: '30', height: '3', diameter: '30',
  steps: '5', rise: '17', tread: '30',
  count: '1', waste: '10', bagYield: '', bagKg: '', cement: '1', sand: '2', gravel: '3', dryFactor: '1.54', cementDensity: '1400',
};

@Component({
  selector: 'app-concrete-calculator',
  imports: [NgTemplateOutlet, ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './concrete-calculator.page.html',
  styleUrl: './concrete-calculator.page.scss',
})
export class ConcreteCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly shapes = SHAPES;
  protected readonly common = COMMON;
  protected readonly bagFields = BAG;
  protected readonly mixFields = MIX;
  protected readonly shape = signal<Shape>('slab');
  protected readonly dims = computed(() => DIMS[this.shape()]);

  /** Solo i campi modificati: gli altri restano sul valore predefinito, scritto nella lingua della pagina. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const it = this.i18n.lang() === 'it';
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) {
      // la larghezza di una gradinata parte da un valore suo, diverso da quello della soletta
      const def = f === 'width' && this.shape() === 'steps' ? '1' : DEFAULTS[f];
      out[f] = this.edited()[f] ?? (it ? def.replace('.', ',') : def);
    }
    return out;
  });

  protected readonly invalid = computed(() => {
    const out: Partial<Record<TextField, boolean>> = {};
    for (const f of [...this.dims(), ...COMMON, ...MIX]) out[f.key] = this.num(f.key, f) === null;
    for (const f of BAG) out[f.key] = this.text()[f.key].trim() !== '' && this.num(f.key, f) === null;
    return out;
  });
  protected readonly hasError = computed(() => Object.values(this.invalid()).some(Boolean));

  protected readonly rows = computed<{ key: string; value: string }[]>(() => {
    if (this.hasError()) return [];
    const fmt = (n: number, dec = 3) => formatNumber(n, this.i18n.lang(), dec);
    const row = (key: string, value: string) => ({ key: 'cnc.out.' + key, value });
    const value = (f: Field) => this.num(f.key, f)!;
    const d: Partial<Record<DimKey, number>> = {};
    for (const f of this.dims()) d[f.key] = value(f);
    const [count, waste] = COMMON.map(value);
    const net = volume(this.shape(), d) * count;
    const total = net * (1 + waste / 100);
    const rows = [row('net', `${fmt(net)} m³`), row('total', `${fmt(total)} m³`), row('liters', `${fmt(total * 1000, 0)} l`)];
    const [bagYield, bagKg] = BAG.map((f) => this.num(f.key, f));
    if (bagYield !== null) {
      const n = bags(total, bagYield);
      rows.push(row('bags', fmt(n, 0)));
      if (bagKg !== null) rows.push(row('bagsKg', `${fmt(n * bagKg, 1)} kg`));
    }
    const [cement, sand, gravel, dryFactor, cementDensity] = MIX.map(value);
    const r = mix(total, { cement, sand, gravel, dryFactor, cementDensity });
    rows.push(
      row('cement', `${fmt(r.cement)} m³`),
      row('cementKg', `${fmt(r.cementKg, 0)} kg`),
      row('sand', `${fmt(r.sand)} m³`),
      row('gravel', `${fmt(r.gravel)} m³`),
    );
    return rows;
  });
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t(r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = { shape: this.shape() };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(CONCRETE_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['shape'] !== undefined) this.shape.set(data['shape'] as Shape);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
  }

  /** Il contesto di ng-template non è tipato. */
  protected asField(key: string): TextField {
    return key as TextField;
  }

  protected setShape(value: string): void {
    this.shape.set(value as Shape);
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }

  private num(key: TextField, r: Range): number | null {
    const n = parseDecimal(this.text()[key], this.i18n.lang());
    return n !== null && n >= r.min && n <= r.max && (!r.int || Number.isInteger(n)) ? n : null;
  }
}
