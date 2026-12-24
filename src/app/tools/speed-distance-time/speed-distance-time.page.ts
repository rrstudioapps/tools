// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  arrival, DISTANCE_UNITS, formatClock, formatPace, fromMs, parseSpeed, parseTime, SPEED_UNITS, trip,
  type DistanceUnit, type SpeedUnit, type Stage,
} from './speed-distance-time';
import { SDT_DICTIONARIES } from './speed-distance-time.i18n';
import { MAX_STAGES, MODES, SHARE_SCHEMA, TEXT_FIELDS, type Mode, type TextField } from './speed-distance-time.share';

interface StageRow {
  id: number;
  distance: string;
  speed: string;
  stop: string;
}

interface Row {
  key: string;
  value: string;
}

const DEFAULTS: Record<TextField, string> = { distance: '150', speed: '90', hours: '1', minutes: '30', seconds: '0', departure: '' };

@Component({
  selector: 'app-speed-distance-time',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speed-distance-time.page.html',
  styleUrl: './speed-distance-time.page.scss',
})
export class SpeedDistanceTimePage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxStages = MAX_STAGES;
  protected readonly distanceUnits = Object.keys(DISTANCE_UNITS) as DistanceUnit[];
  protected readonly speedUnits = SPEED_UNITS;
  protected readonly mode = signal<Mode>('time');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    MODES.map((value) => ({ value, label: this.i18n.t('sdt.mode.' + value) })),
  );
  protected readonly distanceUnit = signal<DistanceUnit>('km');
  protected readonly speedUnit = signal<SpeedUnit>('kmh');

  /** Solo i campi modificati: gli altri restano sul valore predefinito. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) {
      const def = f === 'speed' && this.speedUnit() === 'minkm' ? '6:00' : DEFAULTS[f];
      out[f] = this.edited()[f] ?? def;
    }
    return out;
  });

  protected readonly stages = signal<StageRow[]>([
    { id: 1, distance: '100', speed: '100', stop: '15' },
    { id: 2, distance: '100', speed: '50', stop: '0' },
  ]);
  private nextId = 3;

  protected readonly needsDistance = computed(() => this.mode() === 'speed' || this.mode() === 'time');
  protected readonly needsSpeed = computed(() => this.mode() === 'distance' || this.mode() === 'time');
  protected readonly needsTime = computed(() => this.mode() === 'speed' || this.mode() === 'distance');
  protected readonly usesDeparture = computed(() => this.mode() === 'time' || this.mode() === 'stages');

  private readonly meters = computed(() => this.toMeters(this.text().distance));
  private readonly ms = computed(() => parseSpeed(this.text().speed, this.speedUnit(), this.i18n.lang()));
  private readonly seconds = computed(() => {
    const t = this.text();
    return parseTime(t.hours, t.minutes, t.seconds, this.i18n.lang());
  });
  protected readonly invalid = computed(() => ({
    distance: this.needsDistance() && this.meters() === null,
    speed: this.needsSpeed() && this.ms() === null,
    time: this.needsTime() && this.seconds() === null,
  }));

  /** null se almeno una tappa non è valida. */
  private readonly stageList = computed<Stage[] | null>(() => {
    const out: Stage[] = [];
    for (const s of this.stages()) {
      const distance = this.toMeters(s.distance);
      const speed = parseSpeed(s.speed, this.speedUnit(), this.i18n.lang());
      const stop = this.stopSeconds(s.stop);
      if (distance === null || speed === null || stop === null) return null;
      out.push({ distance, speed, stop });
    }
    return out;
  });

  protected readonly error = computed(() => {
    if (this.mode() === 'stages') {
      if (this.stages().length === 0) return 'sdt.err.empty';
      return this.stageList() ? '' : 'sdt.err.stages';
    }
    return Object.values(this.invalid()).some(Boolean) ? 'sdt.err.fields' : '';
  });

  protected readonly rows = computed<Row[]>(() => {
    if (this.error()) return [];
    switch (this.mode()) {
      case 'speed':
        return this.speedRows(this.meters()! / this.seconds()!);
      case 'distance': {
        const m = this.ms()! * this.seconds()!;
        return this.distanceUnits.map((u) => this.row('distance.' + u, `${this.fmt(m / DISTANCE_UNITS[u])} ${this.unitLabel(u)}`));
      }
      case 'time': {
        const s = this.meters()! / this.ms()!;
        return [this.row('time', formatClock(s)), this.row('hours', `${this.fmt(s / 3600)} h`), ...this.arrivalRows(s)];
      }
      case 'stages': {
        const t = trip(this.stageList()!)!;
        const unit = this.distanceUnit();
        return [
          this.row('total.distance', `${this.fmt(t.distance / DISTANCE_UNITS[unit])} ${this.unitLabel(unit)}`),
          this.row('moving', formatClock(t.moving)),
          this.row('stopped', formatClock(t.stopped)),
          this.row('total', formatClock(t.total)),
          this.row('avg.moving', this.speed(t.movingAverage, this.speedUnit())),
          this.row('avg.overall', this.speed(t.overallAverage, this.speedUnit())),
          ...this.arrivalRows(t.total),
        ];
      }
    }
  });
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t(r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = {
      mode: this.mode(),
      distanceUnit: this.distanceUnit(),
      speedUnit: this.speedUnit(),
      stages: this.stages().map((s) => [s.distance, s.speed, s.stop].map((v) => v.slice(0, 10).replaceAll(';', '')).join(';')),
    };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(SDT_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['mode'] !== undefined) this.mode.set(data['mode'] as Mode);
    if (data['distanceUnit'] !== undefined) this.distanceUnit.set(data['distanceUnit'] as DistanceUnit);
    if (data['speedUnit'] !== undefined) this.speedUnit.set(data['speedUnit'] as SpeedUnit);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
    if (Array.isArray(data['stages'])) {
      this.stages.set(
        data['stages'].map((s) => {
          const [distance = '', speed = '', stop = ''] = s.split(';');
          return { id: this.nextId++, distance, speed, stop };
        }),
      );
    }
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }

  protected setDistanceUnit(value: string): void {
    this.distanceUnit.set(value as DistanceUnit);
  }

  protected setSpeedUnit(value: string): void {
    this.speedUnit.set(value as SpeedUnit);
  }

  protected stageBad(s: StageRow, key: 'distance' | 'speed' | 'stop'): boolean {
    if (key === 'distance') return this.toMeters(s.distance) === null;
    if (key === 'stop') return this.stopSeconds(s.stop) === null;
    return parseSpeed(s.speed, this.speedUnit(), this.i18n.lang()) === null;
  }

  protected setStage(id: number, patch: Partial<StageRow>): void {
    this.stages.update((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  protected addStage(): void {
    if (this.stages().length >= MAX_STAGES) return;
    const speed = this.speedUnit() === 'minkm' ? '6:00' : '90';
    this.stages.update((list) => [...list, { id: this.nextId++, distance: '50', speed, stop: '0' }]);
  }

  protected removeStage(id: number): void {
    this.stages.update((list) => list.filter((s) => s.id !== id));
  }

  private toMeters(text: string): number | null {
    const n = parseDecimal(text, this.i18n.lang());
    return n !== null && n > 0 && n <= 1e9 ? n * DISTANCE_UNITS[this.distanceUnit()] : null;
  }

  private stopSeconds(text: string): number | null {
    if (text.trim() === '') return 0;
    const n = parseDecimal(text, this.i18n.lang());
    return n !== null && n >= 0 && n <= 1e6 ? n * 60 : null;
  }

  private row(key: string, value: string): Row {
    return { key: 'sdt.out.' + key, value };
  }

  private fmt(n: number, decimals = 3): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private unitLabel(unit: DistanceUnit): string {
    return this.i18n.t('sdt.short.' + unit);
  }

  private speed(ms: number, unit: SpeedUnit): string {
    const value = fromMs(ms, unit);
    return `${unit === 'minkm' ? formatPace(value) : this.fmt(value, 2)} ${this.i18n.t('sdt.short.' + unit)}`;
  }

  private speedRows(ms: number): Row[] {
    return SPEED_UNITS.map((u) => this.row('speed.' + u, this.speed(ms, u)));
  }

  private arrivalRows(seconds: number): Row[] {
    const a = arrival(this.text().departure, seconds);
    if (!a) return [];
    return [this.row('arrival', a.days ? `${a.time} ${this.i18n.t('sdt.days', { n: a.days })}` : a.time)];
  }
}
