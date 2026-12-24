// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_ROWS, SHARE_SCHEMA } from './raid-calculator.share';
import { RAID_CALCULATOR_DICTIONARIES } from './raid-calculator.i18n';
import {
  GROUPED, LEVELS, MAX_DISKS, MIN_PER_GROUP, UNITS, computeRaid, defaultGroups, minGroups, type DiskGroup, type Level, type RaidResult, type Unit,
} from './raid-calculator';

interface Row {
  id: number;
  count: string;
  size: string;
}

const NAMES: Record<Level, string> = {
  raid0: 'RAID 0', raid1: 'RAID 1', raid5: 'RAID 5', raid6: 'RAID 6', raid10: 'RAID 10', raid50: 'RAID 50', raid60: 'RAID 60',
  raidz1: 'RAID-Z1', raidz2: 'RAID-Z2', raidz3: 'RAID-Z3',
};

/** Numero di dischi scritto: solo cifre, altrimenti NaN (che il calcolo rifiuta). */
const parseCount = (s: string): number => (/^\s*\d{1,4}\s*$/.test(s) ? Number(s) : NaN);

@Component({
  selector: 'app-raid-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './raid-calculator.page.html',
  styleUrl: './raid-calculator.page.scss',
})
export class RaidCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly levels = LEVELS.map((id) => ({ id, name: NAMES[id] }));
  protected readonly units: Unit[] = ['TB', 'GB', 'TiB'];
  protected readonly maxRows = MAX_ROWS;

  private nextId = 1;
  protected readonly level = signal<Level>('raid5');
  protected readonly unit = signal<Unit>('TB');
  protected readonly rows = signal<Row[]>([{ id: 0, count: '4', size: '4' }]);
  /** Vuoto = scelto in automatico. */
  protected readonly groupsText = signal('');
  protected readonly spareCountText = signal('0');
  /** Vuoto = come il disco più piccolo. */
  protected readonly spareSizeText = signal('');

  protected readonly grouped = computed(() => GROUPED.includes(this.level()));

  private readonly disks = computed<DiskGroup[]>(() => this.rows().map((r) => ({ count: parseCount(r.count), size: this.bytes(r.size) })));
  private readonly total = computed(() => this.disks().reduce((s, d) => s + d.count, 0));
  protected readonly autoGroups = computed(() => (Number.isFinite(this.total()) ? defaultGroups(this.level(), this.total()) : minGroups(this.level())));
  private readonly groups = computed(() => (this.groupsText().trim() === '' ? this.autoGroups() : parseCount(this.groupsText())));

  private readonly spares = computed<DiskGroup | null>(() => {
    const count = this.spareCountText().trim() === '' ? 0 : parseCount(this.spareCountText());
    if (count === 0) return null;
    const size = this.spareSizeText().trim() === '' ? Math.min(...this.disks().map((d) => d.size)) : this.bytes(this.spareSizeText());
    return { count, size };
  });

  private readonly computation = computed(() => computeRaid(this.level(), this.disks(), this.groups(), this.spares()));
  protected readonly error = computed(() => {
    const c = this.computation();
    if (!('error' in c)) return '';
    const level = this.level();
    return this.i18n.t('rdc.err.' + c.error, { min: MIN_PER_GROUP[level] * minGroups(level), per: MIN_PER_GROUP[level], groups: minGroups(level), max: MAX_DISKS });
  });
  protected readonly groupsInvalid = computed(() => {
    const c = this.computation();
    return 'error' in c && (c.error === 'badGroups' || c.error === 'uneven' || c.error === 'perGroup');
  });
  protected readonly spareCountInvalid = computed(() => this.spareCountText().trim() !== '' && Number.isNaN(parseCount(this.spareCountText())));
  protected readonly spareSizeInvalid = computed(() => this.spareSizeText().trim() !== '' && this.badSize(this.spareSizeText()));
  protected readonly result = computed(() => {
    const c = this.computation();
    return 'error' in c ? null : c;
  });

  protected readonly view = computed(() => {
    const r = this.result();
    if (!r) return null;
    return {
      usable: this.tb(r.usable),
      usableBin: this.tib(r.usable),
      efficiency: this.percent(r.efficiency),
      safe: r.safeFailures,
      max: r.maxFailures,
      rows: [
        { key: 'raw', value: this.both(r.raw) },
        { key: 'usableRow', value: this.both(r.usable) },
        { key: 'redundancy', value: this.both(r.redundancy) },
        ...(r.unused > 0 ? [{ key: 'unused', value: this.both(r.unused) }] : []),
        ...(r.spare > 0 ? [{ key: 'spare', value: this.both(r.spare) }] : []),
      ],
      layout: r.groups > 1 ? this.i18n.t('rdc.layout', { groups: r.groups, per: r.perGroup }) : '',
      smallSpare: r.smallSpare,
    };
  });

  protected readonly compare = computed(() =>
    this.levels.flatMap(({ id, name }) => {
      const g = id === this.level() ? this.groups() : defaultGroups(id, this.total());
      const c = computeRaid(id, this.disks(), g, this.spares());
      if ('error' in c) return [];
      return [{ id, name, groups: c.groups, usable: this.tb(c.usable), efficiency: this.percent(c.efficiency), failures: this.failures(c) }];
    }),
  );

  protected readonly summaryText = computed(() => {
    const v = this.view();
    if (!v) return '';
    return [
      NAMES[this.level()] + (v.layout ? ` (${v.layout})` : ''),
      `${this.i18n.t('rdc.usable')}: ${v.usable} (${v.usableBin})`,
      `${this.i18n.t('rdc.efficiency')}: ${v.efficiency}`,
      `${this.i18n.t('rdc.safe')}: ${v.safe}`,
      `${this.i18n.t('rdc.max')}: ${v.max}`,
    ].join('\n');
  });

  // --- stato condiviso ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    level: this.level(),
    unit: this.unit(),
    counts: this.rows().map((r) => r.count.slice(0, 6)),
    sizes: this.rows().map((r) => r.size.slice(0, 16)),
    groups: this.groupsText().slice(0, 4),
    spareCount: this.spareCountText().slice(0, 4),
    spareSize: this.spareSizeText().slice(0, 16),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const level = LEVELS.find((l) => l === s['level']);
    if (level) this.level.set(level);
    if (s['unit'] === 'TB' || s['unit'] === 'GB' || s['unit'] === 'TiB') this.unit.set(s['unit']);
    const counts = s['counts'];
    const sizes = s['sizes'];
    if (Array.isArray(counts) && Array.isArray(sizes) && counts.length > 0 && counts.length === sizes.length) {
      this.rows.set(counts.map((count, i) => ({ id: this.nextId++, count: String(count), size: String(sizes[i]) })));
    }
    if (typeof s['groups'] === 'string') this.groupsText.set(s['groups']);
    if (typeof s['spareCount'] === 'string') this.spareCountText.set(s['spareCount']);
    if (typeof s['spareSize'] === 'string') this.spareSizeText.set(s['spareSize']);
  }

  constructor() {
    this.i18n.register(RAID_CALCULATOR_DICTIONARIES);
  }

  protected setLevel(value: string): void {
    const level = LEVELS.find((l) => l === value);
    if (!level) return;
    this.level.set(level);
    this.groupsText.set('');
  }

  protected setUnit(value: string): void {
    if (value === 'TB' || value === 'GB' || value === 'TiB') this.unit.set(value);
  }

  protected setRow(id: number, key: 'count' | 'size', value: string): void {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  }

  protected addRow(): void {
    if (this.rows().length < MAX_ROWS) this.rows.update((rows) => [...rows, { id: this.nextId++, count: '1', size: rows[rows.length - 1].size }]);
  }

  protected removeRow(id: number): void {
    if (this.rows().length > 1) this.rows.update((rows) => rows.filter((r) => r.id !== id));
  }

  protected badCount(text: string): boolean {
    const n = parseCount(text);
    return !(n >= 1);
  }

  protected badSize(text: string): boolean {
    return !(this.bytes(text) > 0);
  }

  private bytes(text: string): number {
    const n = parseDecimal(text, this.i18n.lang());
    return n === null ? NaN : n * UNITS[this.unit()];
  }

  private num(n: number): string {
    return formatNumber(n, this.i18n.lang(), 2);
  }

  private tb(bytes: number): string {
    return `${this.num(bytes / UNITS.TB)} TB`;
  }

  private tib(bytes: number): string {
    return `${this.num(bytes / UNITS.TiB)} TiB`;
  }

  private both(bytes: number): string {
    return `${this.tb(bytes)} (${this.tib(bytes)})`;
  }

  private percent(x: number): string {
    return `${formatNumber(x * 100, this.i18n.lang(), 1)}%`;
  }

  private failures(r: RaidResult): string {
    return r.safeFailures === r.maxFailures ? String(r.safeFailures) : `${r.safeFailures}-${r.maxFailures}`;
  }
}
