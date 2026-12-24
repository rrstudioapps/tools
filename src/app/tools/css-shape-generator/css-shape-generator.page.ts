// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  BLOB_POINTS, BLOB_SIZE, DEFAULT_BLOB, DEFAULT_CLIP, DEFAULT_WAVE, MAX_POINTS, MAX_SEED, MIN_POINTS, POLYGONS, RADIUS_MAX, RADIUS_PRESETS,
  WAVE_AMPLITUDE, WAVE_COUNT, WAVE_HEIGHT, WAVE_LAYERS, WAVE_WIDTH, addPoint, blobPath, blobSvg, borderRadius, clamp, clipPath, formatPoints,
  parsePoints, parseRadii, waveCss, waveLayers, waveSvg, type Blob2d, type ClipPoint, type ClipShape, type ClipValues, type RadiusUnit, type Wave,
} from './css-shape-generator';
import { CSH_DICTIONARIES } from './css-shape-generator.i18n';
import { SHARE_SCHEMA } from './css-shape-generator.share';

type Tab = 'radius' | 'blob' | 'wave' | 'clip';

const DEFAULT_RADII = RADIUS_PRESETS[RADIUS_PRESETS.length - 1].radii;
const DEFAULT_COLOR = '#6d5ae6';

@Component({
  selector: 'app-css-shape-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './css-shape-generator.page.html',
  styleUrl: './css-shape-generator.page.scss',
})
export class CssShapeGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly tab = signal<Tab>('radius');
  protected readonly tabs = computed<SegmentOption<Tab>[]>(() => [
    { value: 'radius', label: this.i18n.t('csh.tab.radius') },
    { value: 'blob', label: this.i18n.t('csh.tab.blob') },
    { value: 'wave', label: this.i18n.t('csh.tab.wave') },
    { value: 'clip', label: this.i18n.t('csh.tab.clip') },
  ]);

  // ---- border-radius ----
  protected readonly corners = ['tl', 'tr', 'br', 'bl'].map((id, i) => ({ id, h: i, v: i + 4 }));
  protected readonly radiusPresets = RADIUS_PRESETS;
  protected readonly unit = signal<RadiusUnit>('%');
  protected readonly units: SegmentOption<RadiusUnit>[] = [
    { value: '%', label: '%' },
    { value: 'px', label: 'px' },
  ];
  protected readonly radii = signal<readonly number[]>(DEFAULT_RADII);
  protected readonly radiusMax = computed(() => RADIUS_MAX[this.unit()]);
  protected readonly radiusValue = computed(() => borderRadius(this.radii(), this.unit()));

  // ---- blob e onde ----
  protected readonly color = signal(DEFAULT_COLOR);
  protected readonly blob = signal<Blob2d>({ ...DEFAULT_BLOB });
  protected readonly blobFields = [
    { key: 'points', min: BLOB_POINTS[0], max: BLOB_POINTS[1] },
    { key: 'irregularity', min: 0, max: 100 },
  ] as const;
  protected readonly blobSize = BLOB_SIZE;
  protected readonly blobD = computed(() => blobPath(this.blob()));
  protected readonly wave = signal<Wave>({ ...DEFAULT_WAVE });
  protected readonly waveFields = [
    { key: 'count', min: WAVE_COUNT[0], max: WAVE_COUNT[1] },
    { key: 'amplitude', min: WAVE_AMPLITUDE[0], max: WAVE_AMPLITUDE[1] },
    { key: 'layers', min: WAVE_LAYERS[0], max: WAVE_LAYERS[1] },
  ] as const;
  protected readonly waveBox = `0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`;
  protected readonly layers = computed(() => waveLayers(this.wave()));
  protected readonly maxSeed = MAX_SEED;

  // ---- clip-path ----
  protected readonly shapes: readonly ClipShape[] = ['polygon', 'circle', 'ellipse', 'inset'];
  protected readonly polygons = POLYGONS;
  protected readonly shape = signal<ClipShape>('polygon');
  protected readonly points = signal<readonly ClipPoint[]>(parsePoints(POLYGONS[0].points)!);
  /** Testo scritto a mano nel campo, finché i punti non cambiano in altro modo. */
  private readonly typed = signal<string | null>(null);
  protected readonly pointsText = computed(() => this.typed() ?? formatPoints(this.points()));
  protected readonly pointsError = computed(() => this.typed() !== null && parsePoints(this.typed()!) === null);
  protected readonly polygonId = computed(() => POLYGONS.find((p) => p.points === formatPoints(this.points()))?.id ?? '');
  protected readonly canAdd = computed(() => this.points().length < MAX_POINTS);
  protected readonly canRemove = computed(() => this.points().length > MIN_POINTS);
  protected readonly clip = signal<ClipValues>({ ...DEFAULT_CLIP });
  protected readonly clipFields = computed<readonly (keyof ClipValues)[]>(() => {
    if (this.shape() === 'circle') return ['r', 'cx', 'cy'];
    if (this.shape() === 'ellipse') return ['rx', 'ry', 'cx', 'cy'];
    return this.shape() === 'inset' ? ['top', 'right', 'bottom', 'left', 'round'] : [];
  });
  protected readonly clipValue = computed(() => clipPath(this.shape(), this.points(), this.clip()));
  private dragging: number | null = null;

  // ---- risultato ----
  protected readonly svg = computed(() => {
    if (this.tab() === 'blob') return blobSvg(this.blobD(), this.color());
    return this.tab() === 'wave' ? waveSvg(this.layers(), this.color()) : '';
  });
  protected readonly css = computed(() => {
    switch (this.tab()) {
      case 'radius':
        return `border-radius: ${this.radiusValue()};`;
      case 'blob':
        return `width: ${BLOB_SIZE}px;\nheight: ${BLOB_SIZE}px;\nbackground: ${this.color()};\nclip-path: path("${this.blobD()}");`;
      case 'wave':
        return waveCss(this.svg());
      case 'clip':
        return `clip-path: ${this.clipValue()};`;
    }
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    tab: this.tab(),
    unit: this.unit(),
    radii: this.radii().join(','),
    color: this.color(),
    blobPoints: this.blob().points,
    irregularity: this.blob().irregularity,
    blobSeed: this.blob().seed,
    waveCount: this.wave().count,
    amplitude: this.wave().amplitude,
    waveSeed: this.wave().seed,
    layers: this.wave().layers,
    flip: this.wave().flip,
    shape: this.shape(),
    points: formatPoints(this.points()),
    ...this.clip(),
  });

  constructor() {
    this.i18n.register(CSH_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const n = (key: string, fallback: number): number => (typeof data[key] === 'number' ? (data[key] as number) : fallback);
    const s = (key: string): string => (typeof data[key] === 'string' ? (data[key] as string) : '');
    const tab = s('tab');
    if (tab === 'radius' || tab === 'blob' || tab === 'wave' || tab === 'clip') this.tab.set(tab);
    const unit = s('unit');
    if (unit === '%' || unit === 'px') this.unit.set(unit);
    const radii = parseRadii(s('radii'), this.unit());
    if (radii) this.radii.set(radii);
    if (s('color')) this.color.set(s('color'));
    this.blob.update((b) => ({ points: n('blobPoints', b.points), irregularity: n('irregularity', b.irregularity), seed: n('blobSeed', b.seed) }));
    this.wave.update((w) => ({
      count: n('waveCount', w.count),
      amplitude: n('amplitude', w.amplitude),
      seed: n('waveSeed', w.seed),
      layers: n('layers', w.layers),
      flip: typeof data['flip'] === 'boolean' ? data['flip'] : w.flip,
    }));
    const shape = this.shapes.find((x) => x === s('shape'));
    if (shape) this.shape.set(shape);
    const points = parsePoints(s('points'));
    if (points) this.setPoints(points);
    this.clip.update((c) => {
      const next = { ...c };
      for (const key of Object.keys(c) as (keyof ClipValues)[]) next[key] = n(key, c[key]);
      return next;
    });
  }

  /** Legge un numero intero o decimale, lo riporta nei limiti e riscrive il campo; vuoto = invariato. */
  private read(target: EventTarget | null, current: number, min: number, max: number, integer = false): number {
    const input = target as HTMLInputElement;
    const raw = input.value.trim();
    const n = raw === '' ? current : Number(raw);
    let v = Number.isFinite(n) ? clamp(n, min, max) : current;
    if (integer) v = Math.round(v);
    input.value = String(v);
    return v;
  }

  protected setUnit(unit: RadiusUnit): void {
    this.unit.set(unit);
    this.radii.update((r) => r.map((v) => Math.min(v, RADIUS_MAX[unit])));
  }

  protected setRadius(index: number, target: EventTarget | null): void {
    const v = this.read(target, this.radii()[index], 0, this.radiusMax());
    this.radii.update((r) => r.map((old, i) => (i === index ? v : old)));
  }

  protected setRadiusPreset(radii: readonly number[]): void {
    this.unit.set('%');
    this.radii.set(radii);
  }

  protected setBlob(key: keyof Blob2d, target: EventTarget | null, min: number, max: number): void {
    const v = this.read(target, this.blob()[key], min, max, true);
    this.blob.update((b) => ({ ...b, [key]: v }));
  }

  protected setWave(key: 'count' | 'amplitude' | 'layers' | 'seed', target: EventTarget | null, min: number, max: number): void {
    const v = this.read(target, this.wave()[key], min, max, true);
    this.wave.update((w) => ({ ...w, [key]: v }));
  }

  protected setFlip(flip: boolean): void {
    this.wave.update((w) => ({ ...w, flip }));
  }

  /** Solo su clic: il caso non entra mai nell'HTML prerenderizzato. */
  protected newSeed(): void {
    const seed = 1 + Math.floor(Math.random() * MAX_SEED);
    if (this.tab() === 'blob') this.blob.update((b) => ({ ...b, seed }));
    else this.wave.update((w) => ({ ...w, seed }));
  }

  private setPoints(points: readonly ClipPoint[]): void {
    this.typed.set(null);
    this.points.set(points);
  }

  protected setPointsText(value: string): void {
    this.typed.set(value);
    const points = parsePoints(value);
    if (points) this.points.set(points);
  }

  protected setPolygon(id: string): void {
    const p = POLYGONS.find((x) => x.id === id);
    if (p) this.setPoints(parsePoints(p.points)!);
  }

  protected add(): void {
    this.setPoints(addPoint(this.points()));
  }

  protected removeLast(): void {
    if (this.canRemove()) this.setPoints(this.points().slice(0, -1));
  }

  protected setClip(key: keyof ClipValues, target: EventTarget | null): void {
    const v = this.read(target, this.clip()[key], 0, 100);
    this.clip.update((c) => ({ ...c, [key]: v }));
  }

  private movePoint(index: number, x: number, y: number): void {
    const fit = (v: number): number => Math.round(clamp(v, 0, 100));
    this.setPoints(this.points().map((p, i): ClipPoint => (i === index ? [fit(x), fit(y)] : p)));
  }

  protected startDrag(index: number, event: PointerEvent): void {
    event.preventDefault();
    const handle = event.target as HTMLElement;
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    this.dragging = index;
  }

  protected drag(event: PointerEvent, box: HTMLElement): void {
    if (this.dragging === null) return;
    const r = box.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    this.movePoint(this.dragging, ((event.clientX - r.left) / r.width) * 100, ((event.clientY - r.top) / r.height) * 100);
  }

  protected endDrag(): void {
    this.dragging = null;
  }

  protected handleKey(index: number, event: KeyboardEvent): void {
    const step = event.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const [x, y] = this.points()[index];
    this.movePoint(index, x + move[0], y + move[1]);
  }

  protected download(): void {
    const name = this.tab() === 'blob' ? 'blob' : this.i18n.lang() === 'it' ? 'onda' : 'wave';
    saveBytes(new TextEncoder().encode(this.svg()), `${name}.svg`, 'image/svg+xml');
  }

  /** Riporta ai valori iniziali la scheda aperta. */
  protected reset(): void {
    switch (this.tab()) {
      case 'radius':
        this.unit.set('%');
        this.radii.set(DEFAULT_RADII);
        break;
      case 'blob':
        this.blob.set({ ...DEFAULT_BLOB });
        this.color.set(DEFAULT_COLOR);
        break;
      case 'wave':
        this.wave.set({ ...DEFAULT_WAVE });
        this.color.set(DEFAULT_COLOR);
        break;
      case 'clip':
        this.shape.set('polygon');
        this.setPoints(parsePoints(POLYGONS[0].points)!);
        this.clip.set({ ...DEFAULT_CLIP });
        break;
    }
  }
}
