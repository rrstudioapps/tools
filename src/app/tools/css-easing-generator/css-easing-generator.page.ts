// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  BOUNCE_LIMITS, DEFAULT_BOUNCE, DEFAULT_SPRING, KEYWORDS, MAX_SPRING_SECONDS, PRESETS, SPRING_LIMITS, Y_MAX, Y_MIN, bezierCss, bouncePoints, clamp,
  linearCss, parseBezier, springDuration, springPoints, type Bezier, type Bounce, type Point, type Spring,
} from './css-easing-generator';
import { CSE_DICTIONARIES } from './css-easing-generator.i18n';
import { SHARE_SCHEMA } from './css-easing-generator.share';

type Mode = 'bezier' | 'spring' | 'bounce';
type Handle = 1 | 2;

/** Lato del quadrato unitario nel disegno. */
const U = 200;

@Component({
  selector: 'app-css-easing-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './css-easing-generator.page.html',
  styleUrl: './css-easing-generator.page.scss',
})
export class CssEasingGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly presets = PRESETS;
  protected readonly coords = [
    { key: 'x1', min: 0, max: 1 },
    { key: 'y1', min: Y_MIN, max: Y_MAX },
    { key: 'x2', min: 0, max: 1 },
    { key: 'y2', min: Y_MIN, max: Y_MAX },
  ] as const;
  protected readonly springFields = (['stiffness', 'damping', 'mass'] as const).map((key) => ({
    key,
    min: SPRING_LIMITS[key][0],
    max: SPRING_LIMITS[key][1],
    step: key === 'mass' ? 0.1 : 1,
  }));
  protected readonly bounceFields = [
    { key: 'bounces', min: BOUNCE_LIMITS.bounces[0], max: BOUNCE_LIMITS.bounces[1], step: 1 },
    { key: 'elasticity', min: BOUNCE_LIMITS.elasticity[0], max: BOUNCE_LIMITS.elasticity[1], step: 0.05 },
  ] as const;

  protected readonly mode = signal<Mode>('bezier');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'bezier', label: this.i18n.t('cse.mode.bezier') },
    { value: 'spring', label: this.i18n.t('cse.mode.spring') },
    { value: 'bounce', label: this.i18n.t('cse.mode.bounce') },
  ]);
  protected readonly curve = signal<Bezier>({ ...KEYWORDS['ease'] });
  /** Testo scritto a mano nel campo, finché la curva non cambia in altro modo. */
  private readonly typed = signal<string | null>(null);
  protected readonly text = computed(() => this.typed() ?? bezierCss(this.curve()));
  protected readonly textError = computed(() => this.typed() !== null && parseBezier(this.typed()!) === null);
  protected readonly presetId = computed(() => {
    const css = bezierCss(this.curve());
    return PRESETS.find((p) => bezierCss(p.curve) === css)?.id ?? '';
  });
  protected readonly spring = signal<Spring>({ ...DEFAULT_SPRING });
  protected readonly bounce = signal<Bounce>({ ...DEFAULT_BOUNCE });
  protected readonly duration = signal(600);

  private readonly springSeconds = computed(() => springDuration(this.spring()));
  protected readonly tooSlow = computed(() => this.mode() === 'spring' && this.springSeconds() > MAX_SPRING_SECONDS);
  private readonly points = computed<Point[]>(() => {
    if (this.mode() === 'spring') return this.tooSlow() ? [] : springPoints(this.spring());
    return this.mode() === 'bounce' ? bouncePoints(this.bounce()) : [];
  });
  /** Funzione di easing CSS; vuota se la molla è troppo lenta. */
  protected readonly easing = computed(() => {
    if (this.mode() === 'bezier') return bezierCss(this.curve());
    return this.points().length ? linearCss(this.points()) : '';
  });
  /** La durata della molla la decide la fisica, le altre l'utente. */
  protected readonly ms = computed(() => (this.mode() === 'spring' ? Math.round(this.springSeconds() * 1000) : this.duration()));
  protected readonly transition = computed(() => `transition: transform ${this.ms()}ms ${this.easing()};`);

  // --- disegno ---
  protected readonly range = computed(() => {
    const ys = this.mode() === 'bezier' ? [this.curve().y1, this.curve().y2] : this.points().map((p) => p.y);
    const min = this.mode() === 'bezier' ? -0.6 : -0.1;
    const max = this.mode() === 'bezier' ? 1.6 : 1.1;
    return { lo: ys.reduce((a, v) => Math.min(a, v), min), hi: ys.reduce((a, v) => Math.max(a, v), max) };
  });
  protected readonly viewBox = computed(() => {
    const { lo, hi } = this.range();
    return `-12 ${this.py(hi) - 12} ${U + 24} ${(hi - lo) * U + 24}`;
  });
  protected readonly path = computed(() => {
    if (this.mode() !== 'bezier') return this.points().map((p, i) => `${i ? 'L' : 'M'}${p.x * U} ${this.py(p.y)}`).join(' ');
    const c = this.curve();
    return `M0 ${U} C${c.x1 * U} ${this.py(c.y1)} ${c.x2 * U} ${this.py(c.y2)} ${U} 0`;
  });
  protected readonly handles = computed(() => {
    const c = this.curve();
    return ([1, 2] as const).map((n) => {
      const x = n === 1 ? c.x1 : c.x2;
      const y = n === 1 ? c.y1 : c.y2;
      return {
        n,
        x,
        cx: x * U,
        cy: this.py(y),
        ax: n === 1 ? 0 : U,
        ay: n === 1 ? U : 0,
        text: this.i18n.t('cse.handle.value', { x: formatNumber(x, this.i18n.lang(), 2), y: formatNumber(y, this.i18n.lang(), 2) }),
      };
    });
  });
  protected readonly unit = U;

  /** Contatore delle riproduzioni: cambiarlo ricrea le palline e fa ripartire l'animazione (0 = ferme). */
  protected readonly play = signal(0);
  private dragging: Handle | null = null;

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    ...this.curve(),
    duration: this.duration(),
    ...this.spring(),
    ...this.bounce(),
  });

  constructor() {
    this.i18n.register(CSE_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const n = (key: string, fallback: number): number => (typeof data[key] === 'number' ? (data[key] as number) : fallback);
    const mode = data['mode'];
    if (mode === 'bezier' || mode === 'spring' || mode === 'bounce') this.mode.set(mode);
    this.setCurve({ x1: n('x1', this.curve().x1), y1: n('y1', this.curve().y1), x2: n('x2', this.curve().x2), y2: n('y2', this.curve().y2) });
    this.duration.set(n('duration', this.duration()));
    this.spring.update((s) => ({ stiffness: n('stiffness', s.stiffness), damping: n('damping', s.damping), mass: n('mass', s.mass) }));
    this.bounce.update((b) => ({ bounces: n('bounces', b.bounces), elasticity: n('elasticity', b.elasticity) }));
  }

  private py(y: number): number {
    return (1 - y) * U;
  }

  private setCurve(c: Bezier): void {
    this.typed.set(null);
    this.curve.set(c);
  }

  protected setText(value: string): void {
    this.typed.set(value);
    const c = parseBezier(value);
    if (c) this.curve.set(c);
  }

  protected setPreset(id: string): void {
    const p = PRESETS.find((x) => x.id === id);
    if (p) this.setCurve({ ...p.curve });
  }

  /** Legge un campo numerico, lo riporta nei limiti e riscrive il campo; campo vuoto = valore invariato. */
  private read(input: HTMLInputElement, current: number, min: number, max: number): number {
    const raw = input.value.trim();
    const n = raw === '' ? current : Number(raw);
    const v = Number.isFinite(n) ? clamp(n, min, max) : current;
    input.value = String(v);
    return v;
  }

  protected setCoord(key: keyof Bezier, input: EventTarget | null, min: number, max: number): void {
    const v = this.read(input as HTMLInputElement, this.curve()[key], min, max);
    this.setCurve({ ...this.curve(), [key]: v });
  }

  protected setSpring(key: keyof Spring, input: EventTarget | null, min: number, max: number): void {
    const v = this.read(input as HTMLInputElement, this.spring()[key], min, max);
    this.spring.update((s) => ({ ...s, [key]: v }));
  }

  protected setBounce(key: keyof Bounce, input: EventTarget | null, min: number, max: number): void {
    let v = this.read(input as HTMLInputElement, this.bounce()[key], min, max);
    if (key === 'bounces') v = Math.round(v);
    (input as HTMLInputElement).value = String(v);
    this.bounce.update((b) => ({ ...b, [key]: v }));
  }

  protected setDuration(input: EventTarget | null): void {
    const v = Math.round(this.read(input as HTMLInputElement, this.duration(), 50, 10000));
    (input as HTMLInputElement).value = String(v);
    this.duration.set(v);
  }

  protected reset(): void {
    this.setCurve({ ...KEYWORDS['ease'] });
    this.spring.set({ ...DEFAULT_SPRING });
    this.bounce.set({ ...DEFAULT_BOUNCE });
    this.duration.set(600);
    this.play.set(0);
  }

  protected replay(): void {
    this.play.update((n) => n + 1);
  }

  private moveHandle(n: Handle, x: number, y: number): void {
    const round = (v: number): number => Math.round(v * 100) / 100;
    const px = round(clamp(x, 0, 1));
    const py = round(clamp(y, Y_MIN, Y_MAX));
    this.setCurve(n === 1 ? { ...this.curve(), x1: px, y1: py } : { ...this.curve(), x2: px, y2: py });
  }

  protected startDrag(n: Handle, event: PointerEvent): void {
    event.preventDefault();
    (event.target as SVGElement).focus();
    (event.target as SVGElement).setPointerCapture(event.pointerId);
    this.dragging = n;
  }

  protected drag(event: PointerEvent): void {
    const matrix = this.dragging ? (event.currentTarget as SVGSVGElement).getScreenCTM() : null;
    if (!this.dragging || !matrix) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    // dentro l'area visibile: così il disegno non cambia scala mentre si trascina
    const { lo, hi } = this.range();
    this.moveHandle(this.dragging, p.x / U, clamp(1 - p.y / U, lo, hi));
  }

  protected endDrag(): void {
    this.dragging = null;
  }

  protected handleKey(n: Handle, event: KeyboardEvent): void {
    const step = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const c = this.curve();
    this.moveHandle(n, (n === 1 ? c.x1 : c.x2) + move[0], (n === 1 ? c.y1 : c.y2) + move[1]);
  }

  protected seconds(): string {
    return formatNumber(this.ms() / 1000, this.i18n.lang(), 2);
  }
}
