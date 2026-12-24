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
import { SECTIONS, voltageDrop, type Drop, type Material, type System } from './wire-voltage-drop';
import { WVD_DICTIONARIES } from './wire-voltage-drop.i18n';
import { SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './wire-voltage-drop.share';

const LIMITS: Record<TextField, { min: number; max: number }> = {
  length: { min: 0.1, max: 100_000 },
  current: { min: 0.001, max: 10_000 },
  voltage: { min: 1, max: 100_000 },
  section: { min: 0.05, max: 2000 },
  temperature: { min: -50, max: 150 },
  cosPhi: { min: 0.1, max: 1 },
  reactance: { min: 0, max: 1 },
  maxDropPct: { min: 0.1, max: 50 },
};

const DEFAULTS: Record<TextField, string> = {
  length: '30', current: '16', voltage: '230', section: '2.5', temperature: '70', cosPhi: '0.9', reactance: '0.08', maxDropPct: '4',
};
const DEFAULT_VOLTAGE: Record<System, string> = { dc: '12', single: '230', three: '400' };

@Component({
  selector: 'app-wire-voltage-drop',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wire-voltage-drop.page.html',
  styleUrl: './wire-voltage-drop.page.scss',
})
export class WireVoltageDropPage {
  protected readonly i18n = inject(I18nService);

  protected readonly sections = SECTIONS;
  protected readonly system = signal<System>('single');
  protected readonly systems = computed<SegmentOption<System>[]>(() =>
    (['dc', 'single', 'three'] as const).map((value) => ({ value, label: this.i18n.t('wvd.system.' + value) })),
  );
  protected readonly material = signal<Material>('cu');
  protected readonly materials = computed<SegmentOption<Material>[]>(() =>
    (['cu', 'al'] as const).map((value) => ({ value, label: this.i18n.t('wvd.material.' + value) })),
  );
  protected readonly fields = computed<readonly TextField[]>(() =>
    TEXT_FIELDS.filter((f) => this.system() !== 'dc' || (f !== 'cosPhi' && f !== 'reactance')),
  );
  /** Solo i campi modificati: gli altri restano sul valore predefinito, scritto nella lingua della pagina. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const it = this.i18n.lang() === 'it';
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) {
      const fallback = f === 'voltage' ? DEFAULT_VOLTAGE[this.system()] : DEFAULTS[f];
      out[f] = this.edited()[f] ?? (it ? fallback.replace('.', ',') : fallback);
    }
    return out;
  });
  protected readonly values = computed(() => {
    const out: Partial<Record<TextField, number | null>> = {};
    for (const f of this.fields()) {
      const n = parseDecimal(this.text()[f], this.i18n.lang());
      out[f] = n !== null && n >= LIMITS[f].min && n <= LIMITS[f].max ? n : null;
    }
    return out;
  });

  private readonly drop = computed<Drop | null>(() => {
    if (this.fields().some((f) => this.values()[f] === null)) return null;
    const v = this.values() as Record<TextField, number>;
    // in DC cos φ e reattanza non ci sono: voltageDrop li ignora
    return voltageDrop({ ...v, cosPhi: v.cosPhi ?? 1, reactance: v.reactance ?? 0, system: this.system(), material: this.material() });
  });
  protected readonly error = computed(() => {
    const d = this.drop();
    if (!d) return 'wvd.err.fields';
    return d.endV <= 0 ? 'wvd.err.tooLong' : '';
  });
  protected readonly withinLimit = computed(() => {
    const d = this.drop();
    const max = this.values().maxDropPct;
    return !!d && max != null && d.dropPct <= max * (1 + 1e-9);
  });
  protected readonly rows = computed(() => {
    const d = this.drop();
    if (!d || this.error()) return [];
    const fmt = (n: number, dec = 2) => formatNumber(n, this.i18n.lang(), dec);
    const row = (key: string, value: string) => ({ key, value });
    const min = d.minSection === null ? this.i18n.t('wvd.none') : `${fmt(d.minSection)} mm²`;
    const std = d.standardSection === null ? this.i18n.t('wvd.none') : `${fmt(d.standardSection)} mm²`;
    return [
      row('drop', `${fmt(d.dropV)} V`),
      row('pct', `${fmt(d.dropPct)}%`),
      row('end', `${fmt(d.endV)} V`),
      row('loss', `${fmt(d.lossW, 1)} W`),
      row('resistance', `${fmt(d.resistance, 4)} Ω`),
      row('min', min),
      row('standard', std),
    ];
  });
  protected readonly verdict = computed(() =>
    this.i18n.t(this.withinLimit() ? 'wvd.ok' : 'wvd.over', { max: this.text().maxDropPct }),
  );
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t('wvd.out.' + r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = { system: this.system(), material: this.material() };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(WVD_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['system'] !== undefined) this.system.set(data['system'] as System);
    if (data['material'] !== undefined) this.material.set(data['material'] as Material);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }
}
