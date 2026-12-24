// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, effect, untracked,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DIFFICULTIES, MAX_SEED, MAX_SIZE, MAX_WORDS, MIN_SIZE, buildCrossword, buildWordSearch, gridText, parseEntries,
  type Across, type CrossWord, type Difficulty,
} from './crossword-wordsearch-generator';
import { buildPuzzlePdf, type GridCell, type PageFormat, type PdfSection } from './crossword-wordsearch-generator-pdf';
import { CWS_DICTIONARIES } from './crossword-wordsearch-generator.i18n';
import { MAX_SHARED_TEXT, MAX_TITLE, SHARE_SCHEMA } from './crossword-wordsearch-generator.share';

type Kind = 'search' | 'cross';
/** Lato di una casella nell'anteprima SVG. */
const CELL = 30;

@Component({
  selector: 'app-crossword-wordsearch-generator',
  imports: [CopyButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './crossword-wordsearch-generator.page.html',
  styleUrl: './crossword-wordsearch-generator.page.scss',
})
export class CrosswordWordsearchGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly cell = CELL;
  protected readonly maxText = MAX_SHARED_TEXT;
  protected readonly maxTitle = MAX_TITLE;
  protected readonly difficulties = DIFFICULTIES;
  protected readonly sizes = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i);

  protected readonly kind = signal<Kind>('search');
  protected readonly text = signal('');
  protected readonly title = signal('');
  protected readonly difficulty = signal<Difficulty>('medium');
  protected readonly size = signal(0);
  protected readonly seedText = signal('1');
  protected readonly format = signal<PageFormat>('a4');
  protected readonly solution = signal(true);
  protected readonly showSolution = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly kinds = computed<SegmentOption<Kind>[]>(() => [
    { value: 'search', label: this.i18n.t('cws.kind.search') },
    { value: 'cross', label: this.i18n.t('cws.kind.cross') },
  ]);

  protected readonly seed = computed(() => {
    const s = this.seedText().trim();
    return /^\d{1,6}$/.test(s) && Number(s) <= MAX_SEED ? Number(s) : null;
  });
  /** Il testo dopo una breve pausa: con decine di parole rifare lo schema a ogni tasto rallenterebbe la scrittura. */
  private readonly settled = signal('');
  protected readonly parsed = computed(() => parseEntries(this.settled()));
  protected readonly issues = computed(() =>
    this.parsed()
      .issues.slice(0, 8)
      .map((i) => this.i18n.t(`cws.issue.${i.code}`, { line: i.line, max: MAX_WORDS })),
  );
  protected readonly moreIssues = computed(() => Math.max(0, this.parsed().issues.length - 8));

  private readonly search = computed(() => {
    const seed = this.seed();
    const { entries } = this.parsed();
    return this.kind() === 'search' && seed !== null && entries.length ? buildWordSearch(entries, this.difficulty(), this.size(), seed) : null;
  });
  private readonly cross = computed(() => {
    const seed = this.seed();
    const { entries } = this.parsed();
    return this.kind() === 'cross' && seed !== null && entries.length ? buildCrossword(entries, seed) : null;
  });

  /** Griglia da disegnare, uguale per anteprima e PDF. */
  protected readonly puzzle = computed(() => {
    const s = this.search();
    if (s) {
      const cells: GridCell[] = s.letters.map((letter, i) => ({ x: i % s.size, y: Math.floor(i / s.size), letter, number: 0, used: s.used[i] }));
      return { width: s.size, height: s.size, cells, letters: s.letters, unplaced: s.unplaced, placed: s.placed.length };
    }
    const c = this.cross();
    if (!c) return null;
    const cells: GridCell[] = c.letters.flatMap((letter, i) =>
      letter ? [{ x: i % c.width, y: Math.floor(i / c.width), letter, number: c.numbers[i], used: true }] : [],
    );
    return { width: c.width, height: c.height, cells, letters: c.letters, unplaced: c.unplaced, placed: c.placed.length };
  });

  protected readonly unplaced = computed(() => this.puzzle()?.unplaced.map((e) => e.display).join(', ') ?? '');
  /** Parole da cercare, in ordine alfabetico. */
  protected readonly wordList = computed(() =>
    (this.search()?.placed ?? []).map((p) => p.display).sort((a, b) => a.localeCompare(b, this.i18n.lang())),
  );
  protected readonly clueGroups = computed(() => {
    const placed = this.cross()?.placed ?? [];
    return (['across', 'down'] as const).map((dir: Across) => ({
      dir,
      heading: this.i18n.t(`cws.${dir}`),
      items: placed.filter((p) => p.dir === dir).map((p) => ({ number: p.number, text: this.clueText(p), word: p.word })),
    }));
  });
  protected readonly missingClues = computed(() => this.cross()?.placed.filter((p) => !p.clue).length ?? 0);

  protected readonly asText = computed(() => {
    const p = this.puzzle();
    if (!p) return '';
    if (this.kind() === 'search') return `${gridText(p.letters, p.width)}\n\n${this.wordList().join('\n')}`;
    const clues = this.clueGroups()
      .map((g) => [g.heading, ...g.items.map((c) => `${c.number}. ${c.text}`)].join('\n'))
      .join('\n\n');
    // il cruciverba si copia vuoto, con le lettere solo se la soluzione è visibile
    const letters = this.showSolution() ? p.letters : p.letters.map((c) => c && '□');
    return `${gridText(letters, p.width)}\n\n${clues}`;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    kind: this.kind(),
    words: this.text().slice(0, MAX_SHARED_TEXT),
    title: this.title().slice(0, MAX_TITLE),
    difficulty: this.difficulty(),
    size: this.size(),
    seed: this.seed() ?? 1,
    format: this.format(),
    solution: this.solution(),
  });

  private alive = true;

  constructor() {
    this.i18n.register(CWS_DICTIONARIES);
    effect((onCleanup) => {
      const text = this.text();
      if (text === untracked(this.settled)) return;
      const timer = setTimeout(() => this.settled.set(text), 200);
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => (this.alive = false));
  }

  protected restoreShared(data: ShareData): void {
    const { kind, words, title, difficulty, size, seed, format, solution } = data;
    if (kind === 'search' || kind === 'cross') this.kind.set(kind);
    if (typeof words === 'string') this.text.set(words);
    if (typeof title === 'string') this.title.set(title);
    if (typeof difficulty === 'string') this.difficulty.set(difficulty as Difficulty);
    if (typeof size === 'number') this.size.set(size === 0 || size >= MIN_SIZE ? size : 0);
    if (typeof seed === 'number') this.seedText.set(String(seed));
    if (format === 'a4' || format === 'letter') this.format.set(format);
    if (typeof solution === 'boolean') this.solution.set(solution);
  }

  protected setDifficulty(value: string): void {
    this.difficulty.set(value as Difficulty);
  }

  protected setFormat(value: string): void {
    this.format.set(value === 'letter' ? 'letter' : 'a4');
  }

  protected newSeed(): void {
    this.seedText.set(String(crypto.getRandomValues(new Uint32Array(1))[0] % (MAX_SEED + 1)));
    this.failed.set(false);
  }

  protected example(): void {
    this.text.set(this.i18n.t('cws.example'));
    this.title.set(this.i18n.t('cws.example.title'));
  }

  protected clear(): void {
    this.text.set('');
    this.title.set('');
    this.showSolution.set(false);
    this.failed.set(false);
  }

  protected async download(): Promise<void> {
    const p = this.puzzle();
    if (!p || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const search = this.kind() === 'search';
    const name = this.i18n.t(`cws.kind.${this.kind()}`);
    const title = this.title().trim() || name;
    const sections: PdfSection[] = search
      ? [{ heading: '', items: this.wordList() }]
      : this.clueGroups().map((g) => ({ heading: g.heading, items: g.items.map((c) => `${c.number}. ${c.text}`) }));
    const file = this.i18n.t(search ? 'cws.file.search' : 'cws.file.cross');
    try {
      const bytes = await buildPuzzlePdf({
        format: this.format(),
        title,
        solutionTitle: `${title} – ${this.i18n.t('cws.solution')}`,
        width: p.width,
        height: p.height,
        cells: p.cells,
        kind: search ? 'letters' : 'boxes',
        sections,
        solution: this.solution(),
      });
      if (this.alive) saveBytes(bytes, file, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private clueText(word: CrossWord): string {
    return `${word.clue || this.i18n.t('cws.noClue')} (${word.word.length})`;
  }
}
