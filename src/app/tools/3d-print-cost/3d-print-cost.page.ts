// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MATERIALS, lengthFromWeight, printCost, weightFromLength, type Cost, type MaterialId } from './3d-print-cost';
import { TDP_DICTIONARIES } from './3d-print-cost.i18n';
import { SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './3d-print-cost.share';

type Basis = 'weight' | 'length';
type Material = MaterialId | 'custom';
type Diameter = '1.75' | '2.85';

/** Limiti dei campi; `money` = al massimo due decimali, `int` = intero. */
const LIMITS: Record<TextField, { min: number; max: number; int?: boolean; decimals?: number }> = {
  amount: { min: 0.01, max: 100_000 },
  spool: { min: 0, max: 100_000, decimals: 2 },
  density: { min: 0.5, max: 10 },
  waste: { min: 0, max: 100 },
  hours: { min: 0, max: 10_000, int: true },
  mins: { min: 0, max: 59, int: true },
  power: { min: 0, max: 10_000 },
  energy: { min: 0, max: 10, decimals: 6 },
  printer: { min: 0, max: 1_000_000, decimals: 2 },
  life: { min: 100, max: 1_000_000, int: true },
  other: { min: 0, max: 100_000, decimals: 2 },
  markup: { min: 0, max: 1000 },
  copies: { min: 1, max: 10_000, int: true },
};

const DEFAULTS: Record<TextField, string> = {
  amount: '50', spool: '20', density: '1.24', waste: '5', hours: '4', mins: '0', power: '120', energy: '0.3',
  printer: '300', life: '3000', other: '0', markup: '30', copies: '1',
};

@Component({
  selector: 'app-3d-print-cost',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './3d-print-cost.page.html',
  styleUrl: './3d-print-cost.page.scss',
})
export class ThreeDPrintCostPage {
  protected readonly i18n = inject(I18nService);

  protected readonly materialIds: readonly Material[] = [...(Object.keys(MATERIALS) as MaterialId[]), 'custom'];
  protected readonly diameters: readonly Diameter[] = ['1.75', '2.85'];
  protected readonly basis = signal<Basis>('weight');
  protected readonly bases = computed<SegmentOption<Basis>[]>(() =>
    (['weight', 'length'] as const).map((value) => ({ value, label: this.i18n.t('tdp.basis.' + value) })),
  );
  protected readonly material = signal<Material>('pla');
  protected readonly diameter = signal<Diameter>('1.75');
  protected readonly fields = TEXT_FIELDS.filter((f) => f !== 'density');
  /** Solo i campi modificati: gli altri restano sul valore predefinito, scritto nella lingua della pagina. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const m = this.material();
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) out[f] = this.edited()[f] ?? this.localized(DEFAULTS[f]);
    // la densità segue il materiale scelto; si scrive solo per «Altro»
    if (m !== 'custom') out.density = this.localized(String(MATERIALS[m]));
    return out;
  });
  protected readonly values = computed(() => {
    const out = {} as Record<TextField, number | null>;
    for (const f of TEXT_FIELDS) out[f] = this.num(this.text()[f], f);
    return out;
  });

  private readonly job = computed<{ cost: Cost; grams: number; metres: number } | null>(() => {
    if (TEXT_FIELDS.some((f) => this.values()[f] === null)) return null;
    const v = this.values() as Record<TextField, number>;
    const mm = Number(this.diameter());
    const grams = this.basis() === 'weight' ? v.amount : weightFromLength(v.amount, v.density, mm);
    const cost = printCost({
      grams,
      wastePct: v.waste,
      pricePerKgCents: Math.round(v.spool * 100),
      minutes: v.hours * 60 + v.mins,
      powerW: v.power,
      energyMicroPerKwh: Math.round(v.energy * 1_000_000),
      printerCents: Math.round(v.printer * 100),
      lifeHours: v.life,
      otherCents: Math.round(v.other * 100),
      markupPct: v.markup,
      copies: v.copies,
    });
    return { cost, grams, metres: lengthFromWeight(grams, v.density, mm) };
  });
  protected readonly error = computed(() => (this.job() ? '' : 'tdp.err.fields'));
  protected readonly rows = computed(() => {
    const j = this.job();
    if (!j) return [];
    const fmt = (n: number, dec = 2) => formatNumber(n, this.i18n.lang(), dec);
    const row = (key: string, value: string) => ({ key, value });
    const c = j.cost;
    const copies = this.values().copies ?? 1;
    const rows = [
      row('price', this.money(c.unitPriceCents)),
      row('cost', this.money(c.unitCents)),
      row('profit', this.money(c.unitPriceCents - c.unitCents)),
      row('material', this.money(c.materialCents)),
      row('energy', `${this.money(c.energyCents)} (${fmt(c.energyWh / 1000, 3)} kWh)`),
      row('wear', this.money(c.wearCents)),
      row('other', this.money(c.otherCents)),
      row('grams', `${fmt(j.grams)} g`),
      row('metres', `${fmt(j.metres)} m`),
      row('used', `${fmt(c.usedGrams)} g`),
    ];
    if (copies > 1) rows.push(row('totalCost', this.money(c.totalCents)), row('totalPrice', this.money(c.totalPriceCents)));
    return rows;
  });
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t('tdp.out.' + r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = { basis: this.basis(), material: this.material(), diameter: this.diameter() };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(TDP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['basis'] !== undefined) this.basis.set(data['basis'] as Basis);
    if (data['material'] !== undefined) this.material.set(data['material'] as Material);
    if (data['diameter'] !== undefined) this.diameter.set(data['diameter'] as Diameter);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }

  protected setMaterial(value: Material): void {
    // passando ad «Altro» si parte dalla densità mostrata
    if (value === 'custom') this.setText('density', this.text().density);
    this.material.set(value);
  }

  protected labelKey(f: TextField): string {
    return f === 'amount' ? 'tdp.f.amount.' + this.basis() : 'tdp.f.' + f;
  }

  protected localized(value: string): string {
    return this.i18n.lang() === 'it' ? value.replace('.', ',') : value;
  }

  private num(text: string, f: TextField): number | null {
    const { min, max, int, decimals } = LIMITS[f];
    const n = parseDecimal(text, this.i18n.lang());
    if (n === null || n < min || n > max || (int && !Number.isInteger(n))) return null;
    // i soldi non si arrotondano di nascosto: troppi decimali sono un errore
    if (decimals !== undefined && Math.abs(n * 10 ** decimals - Math.round(n * 10 ** decimals)) > 1e-6) return null;
    return n;
  }

  private money(cents: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), { style: 'currency', currency: 'EUR' }).format(cents / 100);
  }
}
