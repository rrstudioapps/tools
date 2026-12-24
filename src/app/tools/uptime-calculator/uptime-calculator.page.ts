// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './uptime-calculator.share';
import { UPTIME_CALCULATOR_DICTIONARIES } from './uptime-calculator.i18n';
import {
  DOWN_UNITS, MAX_COMPONENTS, PERIOD_IDS, combine, downtimeSeconds, errorBudget, fromDowntime, fromPercent, nines, parseComponents,
  splitDuration, type DownUnit, type Period, type Topology,
} from './uptime-calculator';

type Mode = 'percent' | 'downtime' | 'combine' | 'budget';
const MODES: readonly Mode[] = ['percent', 'downtime', 'combine', 'budget'];

/** Durata massima della finestra del budget: dieci anni. */
const MAX_DAYS = 3660;

@Component({
  selector: 'app-uptime-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './uptime-calculator.page.html',
  styleUrl: './uptime-calculator.page.scss',
})
export class UptimeCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('percent');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((value) => ({ value, label: this.i18n.t('upt.mode.' + value) })));
  protected readonly topology = signal<Topology>('series');
  protected readonly topologies = computed<SegmentOption<Topology>[]>(() => [
    { value: 'series', label: this.i18n.t('upt.series') },
    { value: 'parallel', label: this.i18n.t('upt.parallel') },
  ]);
  protected readonly presets = [99, 99.5, 99.9, 99.95, 99.99, 99.999];
  protected readonly periods = PERIOD_IDS;
  protected readonly units = Object.keys(DOWN_UNITS) as DownUnit[];

  protected readonly percentText = linkedSignal(() => formatNumber(99.9, this.i18n.lang(), 1));
  protected readonly downText = signal('30');
  protected readonly unit = signal<DownUnit>('min');
  protected readonly period = signal<Period>('month');
  protected readonly services = signal('');
  protected readonly daysText = signal('30');
  protected readonly spentText = signal('10');

  // --- ingressi letti ---
  private readonly target = computed(() => {
    const n = this.decimal(this.percentText());
    return n === null ? null : fromPercent(n);
  });
  private readonly downSeconds = computed(() => {
    const n = this.number(this.downText());
    return n === null ? null : n * DOWN_UNITS[this.unit()];
  });
  private readonly fromDown = computed(() => {
    const s = this.downSeconds();
    return s === null ? null : fromDowntime(s, this.period());
  });
  private readonly parsed = computed(() => parseComponents(this.services(), (s) => this.decimal(s)));
  private readonly days = computed(() => {
    const n = this.number(this.daysText());
    return n !== null && n > 0 && n <= MAX_DAYS ? n : null;
  });
  private readonly spent = computed(() => {
    const n = this.number(this.spentText());
    return n !== null && n >= 0 ? n * 60 : null;
  });

  protected readonly percentInvalid = computed(() => this.target() === null);
  protected readonly downInvalid = computed(() => this.fromDown() === null);
  protected readonly servicesError = computed(() => {
    const p = this.parsed();
    if (p.tooMany) return this.i18n.t('upt.err.tooMany', { max: MAX_COMPONENTS });
    return p.bad.length > 0 ? this.i18n.t('upt.err.lines', { lines: p.bad.slice(0, 10).join(', ') }) : '';
  });
  protected readonly daysInvalid = computed(() => this.days() === null);
  protected readonly spentInvalid = computed(() => this.spent() === null);

  /** Indisponibilità di cui mostrare i tempi di fermo (null se non calcolabile). */
  private readonly unavailability = computed(() => {
    switch (this.mode()) {
      case 'percent':
        return this.target();
      case 'downtime':
        return this.fromDown();
      case 'combine': {
        const p = this.parsed();
        return this.servicesError() || p.components.length === 0 ? null : combine(p.components.map((c) => c.unavailability), this.topology());
      }
      case 'budget':
        return null;
    }
  });

  protected readonly view = computed(() => {
    const q = this.unavailability();
    if (q === null) return null;
    const n = nines(q);
    return {
      availability: this.percent(q),
      nines: n === null ? '' : this.i18n.t('upt.nines', { n }),
      rows: PERIOD_IDS.map((p) => ({ id: p, time: this.duration(downtimeSeconds(q, p)) })),
    };
  });

  protected readonly components = computed(() =>
    this.parsed().components.map((c, i) => ({
      name: c.name || this.i18n.t('upt.component', { n: i + 1 }),
      single: this.percent(c.single),
      replicas: c.replicas,
      total: this.percent(c.unavailability),
    })),
  );

  protected readonly budget = computed(() => {
    const q = this.target();
    const days = this.days();
    const spent = this.spent();
    if (q === null || days === null || spent === null) return null;
    const b = errorBudget(q, days * 86_400, spent);
    return {
      allowed: this.duration(b.allowed),
      over: b.remaining < 0,
      remaining: this.duration(Math.abs(b.remaining)),
      used: b.used === null ? '' : `${formatNumber(b.used * 100, this.i18n.lang(), 1)}%`,
    };
  });

  protected readonly copyText = computed(() => {
    if (this.mode() === 'budget') {
      const b = this.budget();
      if (!b) return '';
      return [
        `${this.i18n.t('upt.budget.allowed')}: ${b.allowed}`,
        `${this.i18n.t(b.over ? 'upt.budget.over' : 'upt.budget.remaining')}: ${b.remaining}`,
      ].join('\n');
    }
    const v = this.view();
    if (!v) return '';
    return [`${this.i18n.t('upt.availability')}: ${v.availability}`, ...v.rows.map((r) => `${this.i18n.t('upt.period.' + r.id)}: ${r.time}`)].join('\n');
  });

  // --- stato condiviso ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    percent: this.percentText().slice(0, 20),
    down: this.downText().slice(0, 20),
    unit: this.unit(),
    period: this.period(),
    services: this.services().slice(0, 2000),
    topology: this.topology(),
    days: this.daysText().slice(0, 10),
    spent: this.spentText().slice(0, 20),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const mode = MODES.find((m) => m === s['mode']);
    if (mode) this.mode.set(mode);
    if (typeof s['percent'] === 'string') this.percentText.set(s['percent']);
    if (typeof s['down'] === 'string') this.downText.set(s['down']);
    this.setUnit(String(s['unit']));
    this.setPeriod(String(s['period']));
    if (typeof s['services'] === 'string') this.services.set(s['services']);
    if (s['topology'] === 'series' || s['topology'] === 'parallel') this.topology.set(s['topology']);
    if (typeof s['days'] === 'string') this.daysText.set(s['days']);
    if (typeof s['spent'] === 'string') this.spentText.set(s['spent']);
  }

  constructor() {
    this.i18n.register(UPTIME_CALCULATOR_DICTIONARIES);
  }

  protected setUnit(value: string): void {
    const u = this.units.find((x) => x === value);
    if (u) this.unit.set(u);
  }

  protected setPeriod(value: string): void {
    const p = PERIOD_IDS.find((x) => x === value);
    if (p) this.period.set(p);
  }

  protected setPreset(p: number): void {
    this.percentText.set(this.num(p));
  }

  protected num(n: number): string {
    return formatNumber(n, this.i18n.lang(), 3);
  }

  protected example(): void {
    const dec = this.num(99.9);
    this.services.set(`web ${dec} x2\napi ${this.num(99.95)}\ndatabase ${this.num(99.5)}`);
  }

  /** Per le percentuali punto e virgola sono sempre decimali: «99.999» non è novantanovemila. */
  private decimal(text: string): number | null {
    return parseDecimal(text.replace(',', '.'), 'en');
  }

  private number(text: string): number | null {
    return parseDecimal(text, this.i18n.lang());
  }

  /** Percentuale di disponibilità; con tantissimi nove non si arrotonda mai a 100. */
  private percent(q: number): string {
    const lang = this.i18n.lang();
    if (q > 0 && q < 1e-10) return `> ${formatNumber(99.99999999, lang, 8)}%`;
    return `${formatNumber((1 - q) * 100, lang, 8)}%`;
  }

  private duration(seconds: number): string {
    if (seconds < 60) return `${formatNumber(seconds, this.i18n.lang(), 2)} s`;
    const t = splitDuration(seconds);
    return (['d', 'h', 'min', 's'] as const)
      .filter((k) => t[k] > 0)
      .map((k) => `${t[k]} ${this.i18n.t('upt.unit.' + k)}`)
      .join(' ');
  }
}
