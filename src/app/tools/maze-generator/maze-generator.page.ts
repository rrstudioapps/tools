// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, generateMaze, goalPoint, mazeSvg, solutionPath, viewBox, wallsPath, type Difficulty, type Maze, type Shape,
} from './maze-generator';
import { MZG_DICTIONARIES } from './maze-generator.i18n';
import { SHARE_SCHEMA } from './maze-generator.share';

type NumberKey = 'cols' | 'rows' | 'rings' | 'seed' | 'sheets';

/** Lato più lungo del PNG, in pixel (circa 200 dpi su un foglio A4). */
const PNG_SIDE = 2400;

interface Sheet {
  seed: number;
  maze: Maze;
  viewBox: string;
  walls: string;
  solution: string;
  goal: { x: number; y: number } | null;
}

function toPng(maze: Maze, solution: boolean): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([mazeSvg(maze, solution)], { type: 'image/svg+xml' }));
  return new Promise<Uint8Array>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = PNG_SIDE / Math.max(img.width, img.height);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('canvas'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
        else reject(new Error('png'));
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('svg'));
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

@Component({
  selector: 'app-maze-generator',
  imports: [PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './maze-generator.page.html',
  styleUrl: './maze-generator.page.scss',
})
export class MazeGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly limits = LIMITS;
  protected readonly difficulties: Difficulty[] = ['easy', 'medium', 'hard'];

  protected readonly shape = signal<Shape>('rect');
  protected readonly shapes = computed<SegmentOption<Shape>[]>(() =>
    (['rect', 'circle'] as const).map((value) => ({ value, label: this.i18n.t('mzg.shape.' + value) })),
  );
  protected readonly difficulty = signal<Difficulty>('medium');
  protected readonly values: Record<NumberKey, ReturnType<typeof signal<string>>> = {
    cols: signal('15'),
    rows: signal('20'),
    rings: signal('10'),
    seed: signal('1234'),
    sheets: signal('1'),
  };
  protected readonly solution = signal(false);
  protected readonly busy = signal(false);
  protected readonly exportError = signal('');

  /** Campi visibili per la forma scelta. */
  protected readonly fields = computed<NumberKey[]>(() => [...(this.shape() === 'rect' ? (['cols', 'rows'] as const) : (['rings'] as const)), 'seed', 'sheets']);

  protected num(key: NumberKey): number | null {
    const text = this.values[key]().trim();
    const [min, max] = LIMITS[key];
    return /^\d{1,9}$/.test(text) && +text >= min && +text <= max ? +text : null;
  }

  protected readonly invalid = computed(() => this.fields().filter((k) => this.num(k) === null));
  protected readonly errors = computed(() =>
    this.invalid().map((k) => this.i18n.t('mzg.err.range', { field: this.i18n.t('mzg.' + k), min: LIMITS[k][0], max: LIMITS[k][1] })),
  );

  protected readonly sheets = computed<Sheet[]>(() => {
    if (this.invalid().length > 0) return [];
    const shape = this.shape();
    const difficulty = this.difficulty();
    // le dimensioni dell'altra forma non servono
    const cols = shape === 'rect' ? this.num('cols')! : 0;
    const rows = shape === 'rect' ? this.num('rows')! : 0;
    const rings = shape === 'circle' ? this.num('rings')! : 0;
    const first = this.num('seed')!;
    return Array.from({ length: this.num('sheets')! }, (_, i) => {
      const seed = (first + i) % (LIMITS.seed[1] + 1);
      const maze = generateMaze({ shape, difficulty, cols, rows, rings, seed });
      return { seed, maze, viewBox: viewBox(maze), walls: wallsPath(maze), solution: solutionPath(maze), goal: goalPoint(maze) };
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const out: ShareData = { shape: this.shape(), difficulty: this.difficulty(), solution: this.solution() };
    for (const k of Object.keys(this.values) as NumberKey[]) {
      const n = this.num(k);
      if (n !== null) out[k] = n;
    }
    return out;
  };

  constructor() {
    this.i18n.register(MZG_DICTIONARIES);
  }

  protected restoreShared(d: ShareData): void {
    if (d['shape'] === 'rect' || d['shape'] === 'circle') this.shape.set(d['shape']);
    if (typeof d['difficulty'] === 'string') this.difficulty.set(d['difficulty'] as Difficulty);
    if (typeof d['solution'] === 'boolean') this.solution.set(d['solution']);
    for (const k of Object.keys(this.values) as NumberKey[]) if (typeof d[k] === 'number') this.values[k].set(String(d[k]));
  }

  protected newSeed(): void {
    const [n] = crypto.getRandomValues(new Uint32Array(1));
    this.values.seed.set(String(n % (LIMITS.seed[1] + 1)));
  }

  protected alt(s: Sheet): string {
    const text =
      s.maze.shape === 'rect'
        ? this.i18n.t('mzg.alt.rect', { cols: s.maze.width, rows: s.maze.height, seed: s.seed })
        : this.i18n.t('mzg.alt.circle', { rings: s.maze.width / 2, seed: s.seed });
    return this.solution() ? `${text} ${this.i18n.t('mzg.alt.solution')}` : text;
  }

  protected print(): void {
    window.print();
  }

  /** Un file solo, oppure uno ZIP con un file per foglio. */
  protected async download(format: 'svg' | 'png'): Promise<void> {
    const sheets = this.sheets();
    if (this.busy() || sheets.length === 0) return;
    const solution = this.solution();
    const stem = this.i18n.lang() === 'en' ? 'maze' : 'labirinto';
    const type = format === 'svg' ? 'image/svg+xml' : 'image/png';
    this.busy.set(true);
    this.exportError.set('');
    try {
      const files: Record<string, Uint8Array> = {};
      for (const s of sheets) {
        files[`${stem}-${s.seed}.${format}`] = format === 'svg' ? new TextEncoder().encode(mazeSvg(s.maze, solution)) : await toPng(s.maze, solution);
      }
      const names = Object.keys(files);
      if (names.length === 1) saveBytes(files[names[0]], names[0], type);
      else {
        const { zipSync } = await import('fflate');
        saveBytes(zipSync(files, { level: format === 'svg' ? 6 : 0 }), this.i18n.lang() === 'en' ? 'mazes.zip' : 'labirinti.zip', 'application/zip');
      }
    } catch {
      this.exportError.set(this.i18n.t('mzg.err.export'));
    } finally {
      this.busy.set(false);
    }
  }
}
