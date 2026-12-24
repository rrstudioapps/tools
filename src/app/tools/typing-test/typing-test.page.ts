// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DURATIONS, MAX_CUSTOM, MAX_SHARED_TEXT, applyInput, isComplete, newTyping, normalizeTarget, randomText, result, windowStart,
  worstKeys, type TextLang, type Typing,
} from './typing-test';
import { TYPING_DICTIONARIES } from './typing-test.i18n';
import { SHARE_SCHEMA } from './typing-test.share';

type Source = 'words' | 'custom';

/** Caratteri mostrati alla volta. */
const WINDOW = 320;

@Component({
  selector: 'app-typing-test',
  imports: [CopyButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './typing-test.page.html',
  styleUrl: './typing-test.page.scss',
})
export class TypingTestPage {
  protected readonly i18n = inject(I18nService);

  protected readonly source = signal<Source>('words');
  protected readonly sources = computed<SegmentOption<Source>[]>(() => [
    { value: 'words', label: this.i18n.t('typ.source.words') },
    { value: 'custom', label: this.i18n.t('typ.source.custom') },
  ]);
  /** null: segue la lingua dell'interfaccia. */
  private readonly chosenLang = signal<TextLang | null>(null);
  protected readonly textLang = computed<TextLang>(() => this.chosenLang() ?? this.i18n.lang());
  protected readonly durations = DURATIONS;
  /** Secondi; 0 = fino alla fine del testo (solo col testo proprio). */
  protected readonly duration = signal(30);
  protected readonly limit = computed(() => (this.source() === 'words' && this.duration() === 0 ? 30 : this.duration()));
  protected readonly customText = signal('');
  protected readonly maxCustom = MAX_CUSTOM;
  protected readonly maxShared = MAX_SHARED_TEXT;
  /** Scelto solo nel browser: il prerender non deve contenere parole a caso. */
  private readonly seed = signal<number | null>(null);

  private readonly targetText = computed(() => {
    if (this.source() === 'custom') return normalizeTarget(this.customText());
    const seed = this.seed();
    return seed === null ? '' : randomText(this.textLang(), seed);
  });

  private readonly started = signal<number | null>(null);
  private readonly elapsedMs = signal(0);
  protected readonly finished = signal(false);
  /** Lo stato riparte quando cambia il testo da scrivere. */
  private readonly typingState = signal<Typing>(newTyping(''));
  protected readonly typing = computed(() => {
    const s = this.typingState();
    const text = this.targetText();
    return s.target.join('') === text ? s : newTyping(text);
  });

  protected readonly running = computed(() => this.started() !== null && !this.finished());
  protected readonly ready = computed(() => this.typing().target.length > 0);
  protected readonly chars = computed(() => {
    const { target, typed } = this.typing();
    const from = windowStart(target, typed.length);
    return target.slice(from, from + WINDOW).map((c, i) => {
      const at = from + i;
      return { at, c, state: at < typed.length ? (typed[at] === c ? 'ok' : 'ko') : at === typed.length ? 'cur' : '' };
    });
  });
  protected readonly visibleText = computed(() => this.chars().map((c) => c.c).join(''));
  protected readonly clockText = computed(() => {
    const limit = this.limit();
    const s = this.elapsedMs() / 1000;
    return this.num(limit ? Math.max(0, Math.ceil(limit - s)) : Math.floor(s), 0);
  });
  private readonly stats = computed(() => result(this.typing(), this.elapsedMs()));
  protected readonly view = computed(() => {
    const r = this.stats();
    return {
      wpm: this.num(r.wpm, 0),
      raw: this.num(r.raw, 0),
      accuracy: this.num(r.accuracy, 1),
      seconds: this.num(r.seconds, 1),
      correct: this.num(r.correct, 0),
      typed: this.num(r.typed, 0),
      errors: this.num(r.errors, 0),
    };
  });
  protected readonly keys = computed(() =>
    worstKeys(this.typing()).map((k) => ({ ...k, label: k.key === ' ' ? this.i18n.t('typ.key.space') : k.key })),
  );
  protected readonly summary = computed(() => {
    const v = this.view();
    return this.i18n.t('typ.summary', { wpm: v.wpm, acc: v.accuracy, s: v.seconds });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    source: this.source(),
    lang: this.textLang(),
    duration: this.limit(),
    // un testo troppo lungo non entra nel link: meglio niente che tagliato
    text: this.source() === 'custom' && this.customText().length <= MAX_SHARED_TEXT ? this.customText() : '',
  });

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  private tick: ReturnType<typeof setInterval> | undefined;

  constructor() {
    this.i18n.register(TYPING_DICTIONARIES);
    afterNextRender(() => this.newSeed());
    inject(DestroyRef).onDestroy(() => this.stopTick());
  }

  private newSeed(): void {
    this.seed.set(Math.floor(Math.random() * 0x7fffffff));
  }

  protected setSource(source: Source): void {
    this.source.set(source);
    this.restart();
  }

  protected setLang(lang: string): void {
    if (lang !== 'it' && lang !== 'en') return;
    this.chosenLang.set(lang);
    this.restart();
  }

  protected setDuration(value: string): void {
    this.duration.set(Number(value));
    this.restart();
  }

  protected setCustom(text: string): void {
    this.customText.set(text);
    this.restart();
  }

  /** Ricomincia con lo stesso testo. */
  protected restart(): void {
    this.stopTick();
    this.started.set(null);
    this.elapsedMs.set(0);
    this.finished.set(false);
    this.typingState.set(newTyping(this.targetText()));
    const el = this.field()?.nativeElement;
    if (el) el.value = '';
  }

  protected newWords(): void {
    this.newSeed();
    this.restart();
  }

  protected onType(e: Event): void {
    const el = e.target as HTMLTextAreaElement;
    // durante la composizione (tasti morti, tastiere mobili) si aspetta il carattere definitivo
    if ((e as InputEvent).isComposing && /[`´^~¨]$/.test(el.value)) return;
    if (this.finished() || !this.ready()) return;
    const now = performance.now();
    let start = this.started();
    if (start === null) {
      if (!el.value) return;
      start = now;
      this.started.set(start);
      this.tick = setInterval(() => this.onTick(), 200);
    }
    if (this.timeUp(start, now)) return;
    const next = applyInput(this.typing(), el.value);
    this.typingState.set(next);
    this.elapsedMs.set(now - start);
    if (isComplete(next)) this.finish(now - start);
  }

  protected block(e: Event): void {
    e.preventDefault();
  }

  private onTick(): void {
    const start = this.started();
    if (start === null) return;
    const now = performance.now();
    if (!this.timeUp(start, now)) this.elapsedMs.set(now - start);
  }

  private timeUp(start: number, now: number): boolean {
    const limit = this.limit() * 1000;
    if (!limit || now - start < limit) return false;
    this.finish(limit);
    return true;
  }

  private finish(ms: number): void {
    this.stopTick();
    this.elapsedMs.set(ms);
    this.finished.set(true);
  }

  private stopTick(): void {
    clearInterval(this.tick);
    this.tick = undefined;
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['source'] === 'words' || s['source'] === 'custom') this.source.set(s['source']);
    if (s['lang'] === 'it' || s['lang'] === 'en') this.chosenLang.set(s['lang']);
    const d = s['duration'];
    if (d === 0 || DURATIONS.some((x) => x === d)) this.duration.set(d as number);
    if (typeof s['text'] === 'string' && s['text']) this.customText.set(s['text']);
    this.restart();
  }

  private num(n: number, digits: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: digits }).format(n);
  }
}
