// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  BINGO_HEADS, MAX_CARDS, MAX_ITEMS, MAX_ITEM_LENGTH, MAX_SEED, MAX_SERIES, WORD_SIZES, buildCards, neededItems, parseItems,
  type Card, type Mode,
} from './bingo-card-generator';
import { buildCardsPdf, type PageFormat } from './bingo-card-generator-pdf';
import { BCG_DICTIONARIES } from './bingo-card-generator.i18n';
import { MAX_SHARED_TEXT, MAX_TITLE, SHARE_SCHEMA } from './bingo-card-generator.share';

/** Cartelle mostrate in anteprima: le altre stanno solo nel PDF. */
const PREVIEW = 6;

@Component({
  selector: 'app-bingo-card-generator',
  imports: [PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-card-generator.page.html',
  styleUrl: './bingo-card-generator.page.scss',
})
export class BingoCardGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxText = MAX_SHARED_TEXT;
  protected readonly maxTitle = MAX_TITLE;
  protected readonly wordSizes = WORD_SIZES;
  protected readonly heads = BINGO_HEADS;

  protected readonly mode = signal<Mode>('tombola');
  protected readonly seedText = signal('1');
  protected readonly seriesText = signal('1');
  protected readonly cardsText = signal('12');
  protected readonly size = signal<number>(5);
  protected readonly freeCenter = signal(true);
  protected readonly words = signal('');
  protected readonly title = signal('');
  protected readonly format = signal<PageFormat>('a4');
  protected readonly perTombola = signal(6);
  protected readonly perBingo = signal(4);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['tombola', 'bingo75', 'words'] as const).map((value) => ({ value, label: this.i18n.t(`bcg.mode.${value}`) })),
  );

  private integer(text: string, min: number, max: number): number | null {
    const s = text.trim();
    return /^\d{1,6}$/.test(s) && Number(s) >= min && Number(s) <= max ? Number(s) : null;
  }
  protected readonly seed = computed(() => this.integer(this.seedText(), 0, MAX_SEED));
  protected readonly series = computed(() => this.integer(this.seriesText(), 1, MAX_SERIES));
  protected readonly cardCount = computed(() => this.integer(this.cardsText(), 1, MAX_CARDS));
  protected readonly count = computed(() => (this.mode() === 'tombola' ? this.series() : this.cardCount()));
  protected readonly countError = computed(() =>
    this.count() !== null ? '' : this.i18n.t('bcg.err.count', { max: this.mode() === 'tombola' ? MAX_SERIES : MAX_CARDS }),
  );

  protected readonly parsed = computed(() => parseItems(this.words()));
  protected readonly needed = computed(() => neededItems(this.size(), this.freeCenter()));
  protected readonly notes = computed(() => {
    const p = this.parsed();
    const out: string[] = [];
    if (p.duplicates) out.push(this.i18n.t('bcg.note.duplicates', { n: p.duplicates }));
    if (p.tooLong) out.push(this.i18n.t('bcg.note.tooLong', { n: p.tooLong, max: MAX_ITEM_LENGTH }));
    if (p.tooMany) out.push(this.i18n.t('bcg.note.tooMany', { n: p.tooMany, max: MAX_ITEMS }));
    return out;
  });

  protected readonly cards = computed<Card[]>(() => {
    const seed = this.seed();
    const count = this.count();
    if (seed === null || count === null) return [];
    const mode = this.mode();
    const items = mode === 'words' ? this.parsed().items : [];
    return buildCards({ mode, seed, count, size: this.size(), freeCenter: this.freeCenter(), items });
  });
  protected readonly preview = computed(() =>
    this.cards()
      .slice(0, PREVIEW)
      .map((card, index) => ({
        index,
        caption: this.caption(index),
        free: card.free,
        rows: Array.from({ length: card.rows }, (_, r) => card.cells.slice(r * card.cols, (r + 1) * card.cols).map((value, c) => ({ value, at: r * card.cols + c }))),
      })),
  );
  protected readonly hidden = computed(() => this.cards().length - this.preview().length);
  protected readonly pages = computed(() => Math.ceil(this.cards().length / this.perPage()));
  private readonly perPage = computed(() => (this.mode() === 'tombola' ? this.perTombola() : this.perBingo()));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    seed: this.seed() ?? 1,
    series: this.series() ?? 1,
    cards: this.cardCount() ?? 12,
    size: this.size(),
    freeCenter: this.freeCenter(),
    words: this.words().slice(0, MAX_SHARED_TEXT),
    title: this.title().slice(0, MAX_TITLE),
    format: this.format(),
    perTombola: this.perTombola(),
    perBingo: this.perBingo(),
  });

  private alive = true;

  constructor() {
    this.i18n.register(BCG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => (this.alive = false));
  }

  protected restoreShared(data: ShareData): void {
    const { mode, seed, series, cards, size, freeCenter, words, title, format, perTombola, perBingo } = data;
    if (mode === 'tombola' || mode === 'bingo75' || mode === 'words') this.mode.set(mode);
    if (typeof seed === 'number') this.seedText.set(String(seed));
    if (typeof series === 'number') this.seriesText.set(String(series));
    if (typeof cards === 'number') this.cardsText.set(String(cards));
    if (typeof size === 'number') this.size.set(size);
    if (typeof freeCenter === 'boolean') this.freeCenter.set(freeCenter);
    if (typeof words === 'string') this.words.set(words);
    if (typeof title === 'string') this.title.set(title);
    if (format === 'a4' || format === 'letter') this.format.set(format);
    if (typeof perTombola === 'number') this.perTombola.set(perTombola);
    if (typeof perBingo === 'number') this.perBingo.set(perBingo);
  }

  protected setFormat(value: string): void {
    this.format.set(value === 'letter' ? 'letter' : 'a4');
  }

  protected newSeed(): void {
    this.seedText.set(String(crypto.getRandomValues(new Uint32Array(1))[0] % (MAX_SEED + 1)));
    this.failed.set(false);
  }

  protected example(): void {
    this.words.set(this.i18n.t('bcg.example'));
  }

  protected clear(): void {
    this.words.set('');
    this.title.set('');
    this.failed.set(false);
  }

  protected async download(): Promise<void> {
    const cards = this.cards();
    if (!cards.length || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const mode = this.mode();
    const file = this.i18n.t(mode === 'tombola' ? 'bcg.file.tombola' : 'bcg.file.bingo');
    const captions = cards.map((_, i) => this.caption(i));
    try {
      const bytes = await buildCardsPdf({
        format: this.format(),
        cards,
        perPage: this.perPage(),
        caption: (i) => captions[i],
        freeLabel: this.i18n.t('bcg.free'),
        heads: mode === 'bingo75' ? BINGO_HEADS : null,
        wide: mode === 'tombola',
      });
      if (this.alive) saveBytes(bytes, file, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private caption(index: number): string {
    const number =
      this.mode() === 'tombola'
        ? this.i18n.t('bcg.cardSeries', { series: Math.floor(index / 6) + 1, n: (index % 6) + 1 })
        : this.i18n.t('bcg.card', { n: index + 1 });
    const title = this.title().trim();
    return title ? `${title} · ${number}` : number;
  }
}
