// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText } from '../csv-json-converter/convert-io';
import { formatDdm, formatDecimal, formatDms, formatUtm, parseCoordinate } from './coords';
import {
  GEO_FORMATS, GeoError, MAX_GEO_CHARS, detectFormat, lossNotes, parseGeo, summarize, writeGeo,
  type GeoFormat, type GeoSummary, type LossNote,
} from './geo-converter';
import { GCV_DICTIONARIES } from './geo-converter.i18n';
import { SHARE_SCHEMA } from './geo-converter.share';

type Mode = 'file' | 'coords';

interface Result {
  from: GeoFormat;
  to: GeoFormat;
  text: string;
  summary: GeoSummary;
  skipped: number;
  notes: LossNote[];
}

const LABELS: Record<GeoFormat, string> = { gpx: 'GPX', kml: 'KML', geojson: 'GeoJSON', csv: 'CSV' };
const MIME: Record<GeoFormat, string> = {
  gpx: 'application/gpx+xml',
  kml: 'application/vnd.google-earth.kml+xml',
  geojson: 'application/geo+json',
  csv: 'text/csv;charset=utf-8',
};
/** Oltre questa lunghezza il file non va nella casella di testo (la rallenterebbe). */
const MAX_TEXTAREA = 200_000;
const MAX_PREVIEW = 100_000;

@Component({
  selector: 'app-geo-converter',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './geo-converter.page.html',
  styleUrl: './geo-converter.page.scss',
})
export class GeoConverterPage {
  protected readonly i18n = inject(I18nService);
  protected readonly formats = GEO_FORMATS;
  protected readonly labels = LABELS;

  protected readonly mode = signal<Mode>('file');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'file', label: this.i18n.t('gcv.mode.file') },
    { value: 'coords', label: this.i18n.t('gcv.mode.coords') },
  ]);

  // --- file ---
  private readonly source = signal('');
  protected readonly fileName = signal('');
  protected readonly boxText = computed(() => (this.source().length > MAX_TEXTAREA ? '' : this.source()));
  protected readonly to = signal<GeoFormat>('geojson');
  protected readonly asTrack = signal(false);
  protected readonly result = signal<Result | null>(null);
  protected readonly error = signal('');
  protected readonly preview = computed(() => this.result()?.text.slice(0, MAX_PREVIEW) ?? '');
  protected readonly truncated = computed(() => (this.result()?.text.length ?? 0) > MAX_PREVIEW);
  protected readonly counts = computed(() => {
    const s = this.result()?.summary;
    if (!s) return [];
    return (['points', 'tracks', 'routes', 'polygons', 'vertices'] as const).filter((k) => s[k] > 0).map((k) => ({ key: k, n: s[k] }));
  });

  // --- coordinate ---
  protected readonly coordText = signal('');
  protected readonly coord = computed(() => parseCoordinate(this.coordText()));
  protected readonly coordError = computed(() => this.coordText().trim() !== '' && this.coord() === null);
  protected readonly forms = computed(() => {
    const p = this.coord();
    if (!p) return [];
    return [
      { id: 'decimal', value: formatDecimal(p) },
      { id: 'dms', value: formatDms(p) },
      { id: 'ddm', value: formatDdm(p) },
      { id: 'utm', value: formatUtm(p) ?? '' },
      { id: 'geo', value: `geo:${p.lat.toFixed(6)},${p.lon.toFixed(6)}` },
    ];
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode(), to: this.to(), track: this.asTrack() });

  /** Numero dell'ultima conversione chiesta: i risultati arrivati in ritardo vengono scartati. */
  private run = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.i18n.register(GCV_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  protected restoreShared(data: ShareData): void {
    const { mode, to, track } = data;
    if (mode === 'file' || mode === 'coords') this.mode.set(mode);
    if (GEO_FORMATS.includes(to as GeoFormat)) this.to.set(to as GeoFormat);
    if (typeof track === 'boolean') this.asTrack.set(track);
    void this.convert();
  }

  protected setText(text: string): void {
    this.source.set(text);
    this.fileName.set('');
    this.cancel();
    this.timer = setTimeout(() => void this.convert(), 250);
  }

  protected async loadFile(file: File): Promise<void> {
    this.cancel();
    const run = this.run;
    if (file.size > MAX_GEO_CHARS) return this.fail('gcv.err.tooBig');
    let text: string;
    try {
      text = decodeText(await file.arrayBuffer());
    } catch {
      return this.fail('gcv.err.read');
    }
    if (run !== this.run) return;
    this.source.set(text);
    this.fileName.set(file.name);
    await this.convert();
  }

  protected setTo(value: string): void {
    this.to.set(value as GeoFormat);
    void this.convert();
  }

  protected setAsTrack(value: boolean): void {
    this.asTrack.set(value);
    void this.convert();
  }

  protected clear(): void {
    this.cancel();
    this.source.set('');
    this.fileName.set('');
    this.result.set(null);
    this.error.set('');
  }

  protected download(): void {
    const r = this.result();
    if (!r) return;
    const stem = this.fileName().replace(/\.[^.]*$/, '') || (this.i18n.lang() === 'it' ? 'tracciato' : 'track');
    saveBytes(new TextEncoder().encode(r.text), `${safeFileName(stem, 'track')}.${r.to}`, MIME[r.to]);
  }

  private cancel(): void {
    this.run++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private fail(key: string): void {
    this.result.set(null);
    this.error.set(key);
  }

  private async convert(): Promise<void> {
    this.cancel();
    const run = this.run;
    const source = this.source();
    if (source.trim() === '') {
      this.result.set(null);
      this.error.set('');
      return;
    }
    const from = detectFormat(source);
    const to = this.to();
    try {
      const data = await parseGeo(source, from, this.asTrack());
      const text = await writeGeo(data.features, to);
      if (run !== this.run) return;
      this.error.set('');
      this.result.set({ from, to, text, summary: summarize(data.features), skipped: data.skipped, notes: lossNotes(data.features, to) });
    } catch (e) {
      if (run === this.run) this.fail(e instanceof GeoError ? `gcv.err.${e.code}` : 'gcv.err.read');
    }
  }
}
