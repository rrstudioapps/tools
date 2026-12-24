// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { DIFFICULTIES, conflicts, formatGrid, generate, parseGrid, solve, type Difficulty, type Grid } from './sudoku-generator';
import { SDK_DICTIONARIES } from './sudoku-generator.i18n';
import { PER_PAGE, type PerPage, type SudokuSheet } from './sudoku-generator-pdf';
import { SHARE_SCHEMA } from './sudoku-generator.share';

type Mode = 'play' | 'solve';
/** Messaggio sotto la griglia: chiave del dizionario e segnaposto. */
interface Note {
  key: string;
  params?: Record<string, number | string>;
  error?: boolean;
}

const empty = (): Grid => new Array<number>(81).fill(0);
const noFlags = (): boolean[] => new Array<boolean>(81).fill(false);

@Component({
  selector: 'app-sudoku-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sudoku-generator.page.html',
  styleUrl: './sudoku-generator.page.scss',
})
export class SudokuGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly levels = DIFFICULTIES;
  protected readonly perPages = PER_PAGE;
  protected readonly rows = Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c));

  protected readonly mode = signal<Mode>('play');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'play', label: this.i18n.t('sdk.mode.play') },
    { value: 'solve', label: this.i18n.t('sdk.mode.solve') },
  ]);
  protected readonly seed = signal('');
  protected readonly level = signal<Difficulty>('easy');
  protected readonly count = signal('4');
  protected readonly perPage = signal<PerPage>(4);
  protected readonly solutions = signal(true);
  protected readonly paste = signal('');

  protected readonly board = signal<Grid>(empty());
  /** Celle non modificabili: indizi dello schema (o cifre scritte, dopo «Risolvi»). */
  protected readonly given = signal<boolean[]>(noFlags());
  private readonly solution = signal<Grid | null>(null);
  protected readonly wrong = signal<ReadonlySet<number>>(new Set<number>());
  protected readonly note = signal<Note | null>(null);
  /** Schema generato e mostrato, per descrizione e PDF. */
  protected readonly current = signal<{ seed: string; level: Difficulty; clues: number } | null>(null);
  protected readonly busy = signal(false);

  protected readonly text = computed(() => formatGrid(this.board()));
  protected readonly countError = computed(() => {
    const n = Number(this.count());
    return !Number.isInteger(n) || n < 1 || n > 24;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const c = this.current();
    const data: ShareData = { level: c?.level ?? this.level(), perPage: this.perPage(), solutions: this.solutions() };
    const seed = c?.seed ?? this.seed().trim();
    if (seed) data['seed'] = seed;
    if (!this.countError()) data['count'] = Number(this.count());
    return data;
  };

  constructor() {
    this.i18n.register(SDK_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as { seed?: string; level?: Difficulty; count?: number; perPage?: number; solutions?: boolean };
    if (s.level) this.level.set(s.level);
    if (s.count !== undefined) this.count.set(String(s.count));
    if (PER_PAGE.includes(s.perPage as PerPage)) this.perPage.set(s.perPage as PerPage);
    if (s.solutions !== undefined) this.solutions.set(s.solutions);
    if (s.seed) {
      this.seed.set(s.seed);
      this.mode.set('play');
      this.create();
    }
  }

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.clearBoard();
  }

  private clearBoard(): void {
    this.board.set(empty());
    this.given.set(noFlags());
    this.solution.set(null);
    this.current.set(null);
    this.wrong.set(new Set());
    this.note.set(null);
  }

  private randomSeed(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  }

  protected newRandom(): void {
    this.seed.set(this.randomSeed());
    this.create();
  }

  protected create(): void {
    if (!this.browser) return;
    if (!this.seed().trim()) this.seed.set(this.randomSeed());
    const seed = this.seed().trim().slice(0, 44);
    const level = this.level();
    const p = generate(seed, level);
    this.clearBoard();
    this.board.set([...p.puzzle]);
    this.given.set(p.puzzle.map((v) => v > 0));
    this.solution.set(p.solution);
    this.current.set({ seed, level, clues: p.clues });
  }

  protected type(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    // la cifra appena battuta vince su quella già presente, ovunque sia il cursore
    const typed = (event as InputEvent).data ?? '';
    const value = Number(/^[1-9]$/.test(typed) ? typed : input.value.replace(/[^1-9]/g, '').slice(-1));
    input.value = value ? String(value) : '';
    if (this.mode() === 'play' && this.given()[index]) return;
    let board = [...this.board()];
    // nel risolutore, correggere una cifra toglie la soluzione mostrata
    if (this.given().some(Boolean) && this.mode() === 'solve') {
      board = board.map((v, i) => (this.given()[i] ? v : 0));
      this.given.set(noFlags());
    }
    board[index] = value;
    this.board.set(board);
    this.wrong.set(new Set());
    const solution = this.solution();
    this.note.set(this.mode() === 'play' && solution && board.every((v, i) => v === solution[i]) ? { key: 'sdk.done' } : null);
  }

  protected move(event: KeyboardEvent, index: number): void {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 };
    const delta = step[event.key];
    if (delta === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = index + delta;
    if (next >= 0 && next < 81) this.host.nativeElement.querySelector<HTMLInputElement>(`#sdk-c${next}`)?.focus();
  }

  protected check(): void {
    const solution = this.solution();
    if (!solution) return;
    const board = this.board();
    const wrong = new Set(board.flatMap((v, i) => (v && v !== solution[i] ? [i] : [])));
    this.wrong.set(wrong);
    this.note.set(wrong.size ? { key: 'sdk.check.wrong', params: { n: wrong.size }, error: true } : { key: 'sdk.check.ok' });
  }

  protected hint(): void {
    const solution = this.solution();
    if (!solution) return;
    const board = [...this.board()];
    const i = board.findIndex((v, k) => v !== solution[k]);
    if (i < 0) return;
    board[i] = solution[i];
    this.board.set(board);
    this.wrong.set(new Set());
    this.note.set({ key: 'sdk.hint.done', params: { r: Math.floor(i / 9) + 1, c: (i % 9) + 1, v: solution[i] } });
  }

  protected reveal(): void {
    const solution = this.solution();
    if (!solution) return;
    this.board.set([...solution]);
    this.wrong.set(new Set());
    this.note.set({ key: 'sdk.revealed' });
  }

  /** Nel gioco torna allo schema di partenza; nel risolutore svuota la griglia. */
  protected reset(): void {
    if (this.mode() === 'solve') {
      this.paste.set('');
      this.clearBoard();
      return;
    }
    this.board.update((b) => b.map((v, i) => (this.given()[i] ? v : 0)));
    this.wrong.set(new Set());
    this.note.set(null);
  }

  protected load(): void {
    const grid = parseGrid(this.paste());
    if (!grid) {
      this.note.set({ key: 'sdk.err.paste', error: true });
      return;
    }
    this.clearBoard();
    this.board.set(grid);
  }

  protected solveBoard(): void {
    const board = this.board();
    const bad = conflicts(board);
    if (bad.size) {
      this.wrong.set(bad);
      this.note.set({ key: 'sdk.err.conflict', params: { n: bad.size }, error: true });
      return;
    }
    const r = solve(board, 2);
    if (!r.solution) {
      this.note.set({ key: r.aborted ? 'sdk.err.hard' : 'sdk.err.none', error: true });
      return;
    }
    this.given.set(board.map((v) => v > 0));
    this.board.set(r.solution);
    this.wrong.set(new Set());
    this.note.set({ key: r.count > 1 ? 'sdk.solved.many' : r.aborted ? 'sdk.solved.maybe' : 'sdk.solved' });
  }

  protected async download(): Promise<void> {
    const current = this.current();
    if (this.busy() || !current || this.countError()) return;
    this.busy.set(true);
    try {
      const sheets: SudokuSheet[] = [];
      for (let n = 1; n <= Number(this.count()); n++) {
        // il primo è quello sullo schermo, gli altri derivano dal suo seme
        const seed = n === 1 ? current.seed : `${current.seed}-${n}`;
        const p = generate(seed, current.level);
        const label = this.i18n.t('sdk.pdf.label', { n, level: this.i18n.t('sdk.level.' + current.level), seed });
        sheets.push({ label, puzzle: p.puzzle, solution: p.solution });
        // lascia respirare la pagina fra uno schema e l'altro
        await new Promise((resolve) => setTimeout(resolve));
      }
      const { buildSudokuPdf } = await import('./sudoku-generator-pdf');
      const bytes = await buildSudokuPdf({
        title: this.i18n.t('sdk.pdf.title'),
        solutionsTitle: this.i18n.t('sdk.pdf.solutions'),
        sheets,
        perPage: this.perPage(),
        solutions: this.solutions(),
      });
      saveBytes(bytes, `${this.i18n.t('sdk.file')}.pdf`, 'application/pdf');
    } catch {
      this.note.set({ key: 'sdk.err.pdf', error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
