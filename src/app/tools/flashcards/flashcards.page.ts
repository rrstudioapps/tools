// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { FCD_DICTIONARIES } from './flashcards.i18n';
import { MAX_SHARED_TEXT, SHARE_SCHEMA } from './flashcards.share';
import {
  BOXES, MAX_CARDS, MAX_SIDE, MAX_TEXT, answer, boxCounts, cardKey, checkAnswer, fromDeckFile, parseDeck, printSheets, startSession, toDeckFile, toTsv,
  type Flip, type Separator, type Session, type Verdict,
} from './flashcards';

/** Byte massimi di un file caricato. */
const MAX_FILE = 2_000_000;

@Component({
  selector: 'app-flashcards',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './flashcards.page.html',
  styleUrl: './flashcards.page.scss',
})
export class FlashcardsPage {
  protected readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  protected readonly max = { text: MAX_TEXT, cards: MAX_CARDS, side: MAX_SIDE };
  protected readonly separators: readonly Separator[] = ['auto', 'tab', 'semicolon', 'comma'];

  protected readonly text = signal('');
  protected readonly sep = signal<Separator>('auto');
  protected readonly header = signal(false);
  protected readonly shuffleCards = signal(true);
  protected readonly reverse = signal(false);
  protected readonly written = signal(false);
  protected readonly flip = signal<Flip>('long');
  protected readonly fileError = signal('');

  protected readonly deck = computed(() => parseDeck(this.text(), this.sep(), this.header()));
  protected readonly sheets = computed(() => printSheets(this.deck().cards, this.flip()));

  // --- studio (solo in memoria) ---
  /** Scatola di ogni carta già vista, per contenuto: sopravvive alle modifiche del testo. */
  private readonly progress = signal(new Map<string, number>());
  private readonly savedRound = signal(1);
  protected readonly session = signal<Session | null>(null);
  protected readonly flipped = signal(false);
  protected readonly typed = signal('');
  protected readonly verdict = signal<Verdict | null>(null);

  protected readonly card = computed(() => {
    const s = this.session();
    const c = s ? this.deck().cards[s.queue[s.pos]] : undefined;
    if (!c) return null;
    return this.reverse() ? { question: c.back, answer: c.front } : { question: c.front, answer: c.back };
  });
  protected readonly counts = computed(() => boxCounts(this.boxes()));
  protected readonly allMastered = computed(() => this.boxes().length > 0 && this.counts()[BOXES - 1] === this.boxes().length);

  private readonly studyEl = viewChild<ElementRef<HTMLElement>>('study');
  private readonly answerEl = viewChild<ElementRef<HTMLInputElement>>('answerInput');

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    // un mazzo troppo lungo resta fuori: meglio nessun testo che un testo tagliato
    ...(this.text().length <= MAX_SHARED_TEXT ? { text: this.text() } : {}),
    sep: this.sep(),
    header: this.header(),
    shuffle: this.shuffleCards(),
    reverse: this.reverse(),
    written: this.written(),
    flip: this.flip(),
  });

  constructor() {
    this.i18n.register(FCD_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { text, sep, header, shuffle, reverse, written, flip } = data;
    if (typeof text === 'string') this.text.set(text);
    if (typeof sep === 'string') this.setSep(sep);
    if (typeof header === 'boolean') this.header.set(header);
    if (typeof shuffle === 'boolean') this.shuffleCards.set(shuffle);
    if (typeof reverse === 'boolean') this.reverse.set(reverse);
    if (typeof written === 'boolean') this.written.set(written);
    if (flip === 'long' || flip === 'short') this.flip.set(flip);
    this.stop();
  }

  protected setText(value: string): void {
    this.text.set(value);
    this.fileError.set('');
    this.stop();
  }

  protected setSep(value: string): void {
    this.sep.set(this.separators.find((s) => s === value) ?? 'auto');
    this.stop();
  }

  protected setHeader(value: boolean): void {
    this.header.set(value);
    this.stop();
  }

  protected setFlip(value: string): void {
    this.flip.set(value === 'short' ? 'short' : 'long');
  }

  protected setReverse(value: boolean): void {
    this.reverse.set(value);
    this.hide();
  }

  protected setWritten(value: boolean): void {
    this.written.set(value);
    this.hide();
  }

  protected example(): void {
    this.sep.set('auto');
    this.header.set(false);
    this.setText(this.i18n.t('fcd.example'));
  }

  protected clear(): void {
    this.setText('');
    this.progress.set(new Map());
    this.savedRound.set(1);
  }

  protected async load(file: File): Promise<void> {
    this.fileError.set('');
    if (file.size > MAX_FILE) {
      this.fileError.set('fcd.err.fileSize');
      return;
    }
    let content: string;
    try {
      content = await file.text();
    } catch {
      this.fileError.set('fcd.err.file');
      return;
    }
    if (!/\.json$/i.test(file.name)) {
      if (content.length > MAX_TEXT) this.fileError.set('fcd.err.fileSize');
      else {
        this.sep.set('auto');
        this.setText(content);
      }
      return;
    }
    const saved = fromDeckFile(content);
    const tsv = saved ? toTsv(saved.cards) : '';
    if (!saved || tsv.length > MAX_TEXT) {
      this.fileError.set('fcd.err.file');
      return;
    }
    this.sep.set('tab');
    this.header.set(false);
    this.setText(tsv);
    this.progress.set(new Map(saved.cards.map((c, i) => [cardKey(c), saved.boxes[i]])));
    this.savedRound.set(saved.round);
  }

  protected save(): void {
    const cards = this.deck().cards;
    if (!cards.length) return;
    const data = toDeckFile({ cards, boxes: this.boxes(), round: this.session()?.round ?? this.savedRound() });
    saveBytes(new TextEncoder().encode(data), this.i18n.t('fcd.file'), 'application/json');
  }

  protected print(): void {
    window.print();
  }

  // --- studio ----------------------------------------------------------------------------------------------------

  protected start(): void {
    if (!this.deck().cards.length) return;
    this.session.set(startSession(this.boxes(), this.savedRound(), this.rnd()));
    this.hide();
    this.focusStudy();
  }

  protected stop(): void {
    const s = this.session();
    if (s) this.savedRound.set(s.round);
    this.session.set(null);
    this.hide();
  }

  protected resetProgress(): void {
    this.progress.set(new Map());
    this.savedRound.set(1);
    this.session.set(null);
    this.hide();
  }

  protected reveal(): void {
    const c = this.card();
    if (!c || this.flipped()) return;
    this.verdict.set(this.written() && this.typed().trim() ? checkAnswer(c.answer, this.typed()) : null);
    this.flipped.set(true);
    this.focusStudy();
  }

  protected rate(correct: boolean): void {
    const s = this.session();
    if (!s || !this.flipped()) return;
    const next = answer(s, correct, this.rnd());
    this.session.set(next);
    const map = new Map(this.progress());
    this.deck().cards.forEach((c, i) => map.set(cardKey(c), next.boxes[i]));
    this.progress.set(map);
    this.savedRound.set(next.round);
    this.hide();
    this.focusStudy();
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target as HTMLElement).tagName;
    if (tag === 'INPUT') return;
    if ((event.key === ' ' || event.key === 'Enter') && tag !== 'BUTTON') {
      event.preventDefault();
      this.reveal();
    } else if (this.flipped() && (event.key === '1' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      this.rate(false);
    } else if (this.flipped() && (event.key === '2' || event.key === 'ArrowRight')) {
      event.preventDefault();
      this.rate(true);
    }
  }

  private boxes(): number[] {
    const map = this.progress();
    return this.deck().cards.map((c) => map.get(cardKey(c)) ?? 1);
  }

  private rnd(): (() => number) | null {
    return this.shuffleCards() ? Math.random : null;
  }

  private hide(): void {
    this.flipped.set(false);
    this.typed.set('');
    this.verdict.set(null);
  }

  /** Dopo il disegno: campo della risposta se c'è, altrimenti il riquadro di studio (per la tastiera). */
  private focusStudy(): void {
    afterNextRender(
      () => {
        const input = this.answerEl()?.nativeElement;
        if (input) input.focus();
        else this.studyEl()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
