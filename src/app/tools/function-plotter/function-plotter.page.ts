// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import type { AngleMode } from '../scientific-calculator/scientific-calculator';
import {
  DASHES, MAX_EXPR, MAX_FUNCTIONS, PLOT_H, PLOT_W, buildPlot, compile, findIntersections, findRoots, fitY, moveView,
  sample, table, toSvg, validView, type Fn, type Pt, type View,
} from './function-plotter';
import { FPL_DICTIONARIES } from './function-plotter.i18n';
import { SHARE_SCHEMA } from './function-plotter.share';

const BOUNDS = ['xmin', 'xmax', 'ymin', 'ymax'] as const;
const RANGE = ['from', 'to', 'step'] as const;

@Component({
  selector: 'app-function-plotter',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './function-plotter.page.html',
  styleUrl: './function-plotter.page.scss',
})
export class FunctionPlotterPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxFunctions = MAX_FUNCTIONS;
  protected readonly maxExpr = MAX_EXPR;
  protected readonly dashes = DASHES;
  protected readonly viewBox = `0 0 ${PLOT_W} ${PLOT_H}`;
  protected readonly width = PLOT_W;
  protected readonly height = PLOT_H;
  protected readonly boundNames = BOUNDS;
  protected readonly rangeNames = RANGE;

  protected readonly exprs = signal<string[]>(['x^2-4', '2x+1']);
  protected readonly angle = signal<AngleMode>('rad');
  protected readonly bounds: Record<(typeof BOUNDS)[number], WritableSignal<string>> = {
    xmin: signal('-10'),
    xmax: signal('10'),
    ymin: signal('-10'),
    ymax: signal('10'),
  };
  protected readonly range: Record<(typeof RANGE)[number], WritableSignal<string>> = {
    from: signal('-5'),
    to: signal('5'),
    step: signal('1'),
  };
  protected readonly pngFailed = signal(false);

  protected readonly angles = computed<SegmentOption<AngleMode>[]>(() => [
    { value: 'rad', label: this.i18n.t('fpl.rad') },
    { value: 'deg', label: this.i18n.t('fpl.deg') },
  ]);

  protected readonly functions = computed(() =>
    this.exprs().map((text, index) => {
      const c = compile(text, this.angle());
      const error = !c.ok && c.error !== 'empty' ? this.i18n.t('fpl.err.' + c.error, { d: c.detail ?? '' }) : '';
      return { index, text, f: c.ok ? c.f : null, error };
    }),
  );

  private readonly active = computed(() =>
    this.functions().flatMap((fn) => (fn.f ? [{ index: fn.index, name: `f${fn.index + 1}`, text: fn.text, f: fn.f }] : [])),
  );

  protected readonly view = computed<View | null>(() => {
    const lang = this.i18n.lang();
    const [xmin, xmax, ymin, ymax] = BOUNDS.map((n) => parseDecimal(this.bounds[n](), lang));
    if (xmin === null || xmax === null || ymin === null || ymax === null) return null;
    const v = { xmin, xmax, ymin, ymax };
    return validView(v) ? v : null;
  });

  /** Intervallo di x da solo: zeri e intersezioni non cambiano spostandosi in verticale. */
  private readonly xRange = computed(
    () => {
      const v = this.view();
      return v ? ([v.xmin, v.xmax] as const) : null;
    },
    { equal: (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1] },
  );

  private readonly zeros = computed(() => {
    const r = this.xRange();
    return r ? this.active().map((fn) => ({ name: fn.name, ...findRoots(fn.f, r[0], r[1]) })) : [];
  });

  private readonly crossings = computed(() => {
    const r = this.xRange();
    const list = this.active();
    if (!r) return [];
    return list.flatMap((a, i) =>
      list.slice(i + 1).map((b) => ({ name: `${a.name} ∩ ${b.name}`, ...findIntersections(a.f, b.f, r[0], r[1]) })),
    );
  });

  protected readonly plot = computed(() => {
    const v = this.view();
    if (!v) return null;
    return buildPlot(
      this.active().map((fn) => ({ index: fn.index, lines: sample(fn.f, v) })),
      this.zeros().flatMap((z) => z.xs),
      this.crossings().flatMap((c) => c.points),
      v,
      (n) => formatNumber(n, this.i18n.lang(), 12),
    );
  });

  /** Posizione delle etichette, tenute dentro il riquadro quando l'asse è fuori. */
  protected readonly labelPos = computed(() => {
    const p = this.plot();
    return {
      x: Math.min(PLOT_W - 40, Math.max(4, (p?.axisY ?? 0) + 4)),
      y: Math.min(PLOT_H - 4, Math.max(14, (p?.axisX ?? PLOT_H) + 16)),
    };
  });

  protected readonly zeroLines = computed(() =>
    this.zeros().map((z) => ({ name: z.name, text: this.listText(z.flat, z.more, z.xs.map((x) => this.num(x))) })),
  );

  protected readonly crossingLines = computed(() =>
    this.crossings().map((c) => ({ name: c.name, text: this.listText(c.flat, c.more, c.points.map((p) => this.point(p))) })),
  );

  protected readonly tableData = computed(() => {
    const lang = this.i18n.lang();
    const [from, to, step] = RANGE.map((n) => parseDecimal(this.range[n](), lang));
    const list = this.active();
    if (from === null || to === null || step === null || !list.length) return null;
    const rows = table(list.map((fn): Fn => fn.f), from, to, step);
    if (!rows) return null;
    const cell = (y: number) => (Number.isFinite(y) ? this.num(y) : '—');
    return { names: list.map((fn) => fn.name), rows: rows.map((r) => [this.num(r.x), ...r.ys.map(cell)]) };
  });

  protected readonly csv = computed(() => {
    const t = this.tableData();
    if (!t) return '';
    // in italiano la virgola è decimale e i campi si separano col punto e virgola, senza separatori di migliaia
    const it = this.i18n.lang() === 'it';
    const sep = it ? ';' : ',';
    const thousands = it ? /\./g : /,/g;
    return [['x', ...t.names], ...t.rows].map((r) => r.map((c) => c.replace(thousands, '')).join(sep)).join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { exprs: this.exprs, angle: this.angle, ...this.bounds, ...this.range };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    if (!this.exprs().length) this.exprs.set(['']);
  }

  constructor() {
    this.i18n.register(FPL_DICTIONARIES);
  }

  protected setExpr(i: number, value: string): void {
    this.exprs.update((list) => list.map((e, j) => (j === i ? value : e)));
  }

  protected add(): void {
    this.exprs.update((list) => (list.length < MAX_FUNCTIONS ? [...list, ''] : list));
  }

  protected remove(i: number): void {
    this.exprs.update((list) => list.filter((_, j) => j !== i));
  }

  protected clear(): void {
    this.exprs.set(['']);
    this.reset();
  }

  protected zoom(factor: number): void {
    this.move(factor, 0, 0);
  }

  protected move(factor: number, dx: number, dy: number): void {
    const v = this.view();
    if (v) this.setView(moveView(v, factor, dx, dy));
  }

  protected fit(): void {
    const v = this.view();
    if (v) this.setView(fitY(this.active().map((fn) => fn.f), v));
  }

  protected reset(): void {
    this.setView({ xmin: -10, xmax: 10, ymin: -10, ymax: 10 });
  }

  protected downloadSvg(): void {
    const svg = this.svgText();
    if (svg) saveBytes(new TextEncoder().encode(svg), this.i18n.t('fpl.file') + '.svg', 'image/svg+xml');
  }

  protected downloadPng(): void {
    const svg = this.svgText();
    if (!svg || !this.isBrowser) return;
    const name = this.i18n.t('fpl.file') + '.png';
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    const fail = () => {
      URL.revokeObjectURL(url);
      this.pngFailed.set(true);
    };
    img.onerror = fail;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fail();
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        this.pngFailed.set(!blob);
        if (blob) saveBytes(blob, name, 'image/png');
      }, 'image/png');
    };
    img.src = url;
  }

  private svgText(): string {
    const p = this.plot();
    return p ? toSvg(p, this.active().map((fn) => ({ index: fn.index, text: `${fn.name}(x) = ${fn.text}` }))) : '';
  }

  private setView(v: View): void {
    const lang = this.i18n.lang();
    for (const n of BOUNDS) {
      // senza separatore delle migliaia: il testo si rilegge sempre allo stesso modo
      const s = String(v[n]);
      this.bounds[n].set(lang === 'it' ? s.replace('.', ',') : s);
    }
  }

  private num(n: number): string {
    return formatNumber(n, this.i18n.lang(), 6);
  }

  private point(p: Pt): string {
    return `(${this.num(p.x)}${this.i18n.lang() === 'it' ? ';' : ','} ${this.num(p.y)})`;
  }

  private listText(flat: boolean, more: boolean, items: string[]): string {
    const parts: string[] = [];
    if (flat) parts.push(this.i18n.t('fpl.flat'));
    if (items.length) parts.push(items.join(' · ') + (more ? ' …' : ''));
    return parts.join(' ') || this.i18n.t('fpl.none');
  }
}
