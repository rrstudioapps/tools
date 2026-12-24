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
  type Device, type Period, MAX_ROWS, costCents, decodeDevice, emptyDevice, encodeDevice, evaluate, formatCents, kwh, parsePrice,
} from './electricity-cost';
import { ELC_DICTIONARIES } from './electricity-cost.i18n';
import { SHARE_SCHEMA } from './electricity-cost.share';

interface Row extends Device {
  id: number;
}

const PERIODS: readonly Period[] = ['day', 'month', 'year'];

@Component({
  selector: 'app-electricity-cost',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './electricity-cost.page.html',
  styleUrl: './electricity-cost.page.scss',
})
export class ElectricityCostPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxRows = MAX_ROWS;

  private nextId = 1;
  protected readonly priceText = signal('');
  protected readonly rows = signal<Row[]>([{ ...emptyDevice(), id: 0 }]);

  private readonly results = computed(() => {
    const lang = this.i18n.lang();
    return this.rows().map((r) => evaluate(r, (s) => parseDecimal(s, lang)));
  });
  private readonly price = computed(() => parsePrice(this.priceText(), (s) => parseDecimal(s, this.i18n.lang())));
  protected readonly priceError = computed(() => this.priceText().trim() !== '' && this.price() === null);

  /** Errore di ogni riga (null se è vuota o valida). */
  protected readonly errors = computed(() =>
    this.results().map((r) => (r.kind === 'error' ? { field: r.field, text: this.i18n.t('elc.err.' + r.field) } : null)),
  );

  /** Totali e righe già formattati; null finché non c'è un apparecchio valido. */
  protected readonly report = computed(() => {
    const lang = this.i18n.lang();
    const price = this.price();
    const rows = this.rows();
    const valid = this.results().flatMap((r, i) => (r.kind === 'ok' ? [{ row: rows[i], index: i, active: r.active, idle: r.idle }] : []));
    if (valid.length === 0) return null;
    const energy = (weekly: number, period: Period) => formatNumber(kwh(weekly, period), lang, 2);
    const money = (weekly: number, period: Period) => (price === null ? '' : formatCents(costCents(weekly, price, period), lang));
    const idle = valid.reduce((s, v) => s + v.idle, 0);
    const total = valid.reduce((s, v) => s + v.active, idle);
    return {
      totals: PERIODS.map((period) => ({ period, label: this.i18n.t('elc.period.' + period), kwh: energy(total, period), cost: money(total, period) })),
      standby: idle
        ? {
            share: this.i18n.t('elc.standbyShare', { kwh: energy(idle, 'year'), pct: formatNumber((idle / total) * 100, lang, 1) }),
            cost: price === null ? '' : this.i18n.t('elc.standbyCost', { money: money(idle, 'year') }),
          }
        : null,
      lines: valid.map((v) => {
        const weekly = v.active + v.idle;
        return {
          id: v.row.id,
          name: this.nameOf(v.row, v.index),
          energy: this.i18n.t('elc.line', { month: energy(weekly, 'month'), year: energy(weekly, 'year') }),
          cost: price === null ? '' : this.i18n.t('elc.lineCost', { month: money(weekly, 'month'), year: money(weekly, 'year') }),
        };
      }),
    };
  });

  protected readonly copyText = computed(() => {
    const r = this.report();
    if (!r) return '';
    const join = (parts: string[]) => parts.filter(Boolean).join(' · ');
    return [
      this.i18n.t('elc.total'),
      ...r.totals.map((t) => `${t.label}: ${join([`${t.kwh} kWh`, t.cost && `${t.cost} €`])}`),
      ...(r.standby ? [join([r.standby.share, r.standby.cost])] : []),
      '',
      this.i18n.t('elc.byDevice'),
      ...r.lines.map((l) => `${l.name}: ${join([l.energy, l.cost])}`),
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ price: this.priceText().slice(0, 20), devices: this.rows().map(encodeDevice) });
  protected restoreShared(data: ShareData): void {
    if (typeof data['price'] === 'string') this.priceText.set(data['price']);
    const list = data['devices'];
    if (!Array.isArray(list)) return;
    const rows = list.flatMap((text) => {
      const d = decodeDevice(text);
      return d ? [{ ...d, id: this.nextId++ }] : [];
    });
    if (rows.length) this.rows.set(rows);
  }

  constructor() {
    this.i18n.register(ELC_DICTIONARIES);
  }

  protected nameOf(row: Row, index: number): string {
    return row.name.trim() || this.i18n.t('elc.device.n', { n: index + 1 });
  }

  protected update(id: number, field: keyof Device, value: string): void {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  protected add(): void {
    this.rows.update((rows) => (rows.length >= MAX_ROWS ? rows : [...rows, { ...emptyDevice(), id: this.nextId++ }]));
  }

  protected remove(id: number): void {
    this.rows.update((rows) => rows.filter((r) => r.id !== id));
  }

  protected clear(): void {
    this.priceText.set('');
    this.rows.set([{ ...emptyDevice(), id: this.nextId++ }]);
  }
}
