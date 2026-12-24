// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText } from '../csv-json-converter/convert-io';
import { GeoError, MAX_GEO_CHARS, detectFormat, parseGeo, toGpx } from '../geo-converter/geo-converter';
import {
  KM, MILE, SMOOTHING, analyze, formatDuration, length, pointCount, prepareExport, profilePaths, trackOf, trackPaths,
  type Smoothing, type Track,
} from './gpx-analyzer';
import { GPA_DICTIONARIES } from './gpx-analyzer.i18n';
import { SHARE_SCHEMA } from './gpx-analyzer.share';

type Unit = 'km' | 'mi';

const TRIMS = [0, 100, 200, 500, 1000];
const TOLERANCES = [0, 2, 5, 10, 25];
const MAX_ROWS = 300;

@Component({
  selector: 'app-gpx-analyzer',
  imports: [CopyButton, FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gpx-analyzer.page.html',
  styleUrl: './gpx-analyzer.page.scss',
})
export class GpxAnalyzerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly smoothings = Object.keys(SMOOTHING) as Smoothing[];
  protected readonly trims = TRIMS;
  protected readonly tolerances = TOLERANCES;
  protected readonly maxRows = MAX_ROWS;

  protected readonly smoothing = signal<Smoothing>('medium');
  protected readonly unit = signal<Unit>('km');
  protected readonly trim = signal(0);
  protected readonly tolerance = signal(0);
  protected readonly noTimes = signal(false);

  protected readonly fileName = signal('');
  protected readonly error = signal('');
  private readonly track = signal<Track | null>(null);
  private trackName = '';

  private readonly unitMeters = computed(() => (this.unit() === 'km' ? KM : MILE));
  protected readonly stats = computed(() => {
    const t = this.track();
    return t ? analyze(t, this.smoothing(), this.unitMeters()) : null;
  });

  private readonly exported = computed(() => {
    const t = this.track();
    return t ? prepareExport(t, { trim: this.trim(), tolerance: this.tolerance(), noTimes: this.noTimes() }) : [];
  });
  protected readonly exportedCount = computed(() => pointCount(this.exported()));
  protected readonly exportInfo = computed(() =>
    this.i18n.t('gpa.export.info', { from: this.stats()?.points ?? 0, to: this.exportedCount(), distance: this.dist(length(this.exported())) }),
  );
  /** true se il file scaricato ha un disegno diverso dall'originale. */
  protected readonly changed = computed(() => this.trim() > 0 || this.tolerance() > 0);

  protected readonly map = computed(() => {
    const t = this.track();
    if (!t) return { full: '', kept: '' };
    const [full, kept] = trackPaths([t, this.exported()], 600, 360);
    return { full, kept };
  });
  protected readonly profile = computed(() => profilePaths(this.stats()?.profile ?? [], 600, 160));

  protected readonly cards = computed(() => {
    const s = this.stats();
    if (!s) return [];
    const list: { id: string; value: string }[] = [{ id: 'distance', value: this.dist(s.distance) }];
    if (s.gain !== null) {
      list.push(
        { id: 'gain', value: this.meters(s.gain) },
        { id: 'loss', value: this.meters(s.loss!) },
        { id: 'minEle', value: this.meters(s.minEle!) },
        { id: 'maxEle', value: this.meters(s.maxEle!) },
      );
    }
    if (s.totalTime !== null) list.push({ id: 'totalTime', value: formatDuration(s.totalTime) });
    if (s.movingTime !== null) list.push({ id: 'movingTime', value: formatDuration(s.movingTime) });
    if (s.avgSpeed !== null) list.push({ id: 'avgSpeed', value: this.speed(s.avgSpeed) });
    if (s.movingSpeed !== null) {
      list.push({ id: 'movingSpeed', value: this.speed(s.movingSpeed) }, { id: 'pace', value: `${formatDuration(this.unitMeters() / s.movingSpeed)} /${this.unit()}` });
    }
    if (s.maxSpeed !== null) list.push({ id: 'maxSpeed', value: this.speed(s.maxSpeed) });
    return list;
  });

  protected readonly rows = computed(() =>
    (this.stats()?.splits ?? []).map((x) => ({
      n: x.n,
      distance: this.dist(x.distance),
      time: x.time === null ? '—' : formatDuration(x.time),
      ele: x.eleDiff === null ? '—' : `${Math.round(x.eleDiff) > 0 ? '+' : ''}${this.meters(x.eleDiff)}`,
    })),
  );
  protected readonly shownRows = computed(() => this.rows().slice(0, MAX_ROWS));
  protected readonly splitsText = computed(() =>
    [
      ['n', 'distance', 'time', 'ele'].map((k) => this.i18n.t(`gpa.split.${k}`)).join('\t'),
      ...this.rows().map((r) => [r.n, r.distance, r.time, r.ele].join('\t')),
    ].join('\n'),
  );
  protected readonly profileAlt = computed(() => {
    const s = this.stats();
    return s && s.minEle !== null
      ? this.i18n.t('gpa.profile.alt', { min: Math.round(s.minEle), max: Math.round(s.maxEle!), distance: this.dist(s.distance) })
      : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    smoothing: this.smoothing(),
    unit: this.unit(),
    trim: this.trim(),
    tolerance: this.tolerance(),
    noTimes: this.noTimes(),
  });

  /** Numero dell'ultima lettura chiesta: un file letto in ritardo non sovrascrive quello nuovo. */
  private run = 0;

  constructor() {
    this.i18n.register(GPA_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.run++);
  }

  protected restoreShared(data: ShareData): void {
    const { smoothing, unit, trim, tolerance, noTimes } = data;
    if (this.smoothings.includes(smoothing as Smoothing)) this.smoothing.set(smoothing as Smoothing);
    if (unit === 'km' || unit === 'mi') this.unit.set(unit);
    if (TRIMS.includes(trim as number)) this.trim.set(trim as number);
    if (TOLERANCES.includes(tolerance as number)) this.tolerance.set(tolerance as number);
    if (typeof noTimes === 'boolean') this.noTimes.set(noTimes);
  }

  protected setSmoothing(value: string): void {
    this.smoothing.set(value as Smoothing);
  }

  protected setUnit(value: string): void {
    this.unit.set(value as Unit);
  }

  protected async loadFile(file: File): Promise<void> {
    const run = ++this.run;
    this.reset();
    if (file.size > MAX_GEO_CHARS) return this.error.set('gpa.err.tooBig');
    try {
      const text = decodeText(await file.arrayBuffer());
      const data = await parseGeo(text, detectFormat(text), true);
      if (run !== this.run) return;
      const track = trackOf(data.features);
      if (track.length === 0) return this.error.set('gpa.err.noTrack');
      this.trackName = data.features.find((f) => (f.kind === 'track' || f.kind === 'route') && f.name)?.name ?? '';
      this.fileName.set(file.name);
      this.track.set(track);
    } catch (e) {
      if (run === this.run) this.error.set(e instanceof GeoError ? `gpa.err.${e.code}` : 'gpa.err.read');
    }
  }

  protected clear(): void {
    this.run++;
    this.reset();
  }

  protected download(): void {
    if (this.exportedCount() === 0) return;
    const gpx = toGpx([{ kind: 'track', name: this.trackName, desc: '', parts: this.exported() }]);
    const stem = safeFileName(this.fileName().replace(/\.[^.]*$/, ''), 'track');
    const suffix = this.i18n.lang() === 'it' ? 'nuova' : 'new';
    saveBytes(new TextEncoder().encode(gpx), `${stem}-${suffix}.gpx`, 'application/gpx+xml');
  }

  private reset(): void {
    this.track.set(null);
    this.fileName.set('');
    this.error.set('');
    this.trackName = '';
  }

  private num(n: number, decimals: number): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private dist(meters: number): string {
    return `${this.num(meters / this.unitMeters(), 2)} ${this.unit()}`;
  }

  private meters(n: number): string {
    return `${this.num(Math.round(n), 0)} m`;
  }

  private speed(metersPerSecond: number): string {
    const perHour = (metersPerSecond * 3600) / this.unitMeters();
    return `${this.num(perHour, 1)} ${this.unit() === 'km' ? 'km/h' : 'mph'}`;
  }
}
