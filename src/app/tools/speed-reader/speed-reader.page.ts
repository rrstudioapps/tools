// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_WPM, MAX_TEXT, MAX_WPM, MIN_WPM, clampWpm, delayFor, formatDuration, nextSentence, previousSentence, remainingMs,
  splitAtPivot, tokenize, type Timing,
} from './speed-reader';
import { SPR_DICTIONARIES } from './speed-reader.i18n';
import { SHARE_SCHEMA } from './speed-reader.share';

@Component({
  selector: 'app-speed-reader',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speed-reader.page.html',
  styleUrl: './speed-reader.page.scss',
})
export class SpeedReaderPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly minWpm = MIN_WPM;
  protected readonly maxWpm = MAX_WPM;

  protected readonly text = signal('');
  protected readonly wpm = signal(DEFAULT_WPM);
  protected readonly punctuation = signal(true);
  protected readonly longWords = signal(true);
  protected readonly index = signal(0);
  protected readonly playing = signal(false);
  protected readonly reduced = signal(false);

  protected readonly tooLong = computed(() => this.text().length > MAX_TEXT);
  protected readonly tooLongText = computed(() => this.i18n.t('spr.tooLong', { n: MAX_TEXT }));
  protected readonly tokens = computed(() => (this.tooLong() ? [] : tokenize(this.text())));
  private readonly timing = computed<Timing>(() => ({ wpm: this.wpm(), punctuation: this.punctuation(), longWords: this.longWords() }));
  private readonly token = computed(() => this.tokens()[this.index()] ?? null);
  protected readonly parts = computed(() => {
    const t = this.token();
    return t ? splitAtPivot(t.text) : null;
  });
  protected readonly left = computed(() => formatDuration(remainingMs(this.tokens(), this.index(), this.timing())));
  /** Annunciato ai lettori di schermo: non cambia a ogni parola mentre si legge. */
  protected readonly status = computed(() => {
    const t = this.token();
    if (!t) return '';
    return this.playing()
      ? this.i18n.t('spr.status.playing')
      : this.i18n.t('spr.status.paused', { i: this.index() + 1, n: this.tokens().length, word: t.text });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { text: this.text, wpm: this.wpm, punctuation: this.punctuation, longWords: this.longWords };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    this.stop();
    applyShare(data, this.shared);
    this.index.set(0);
  }

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.i18n.register(SPR_DICTIONARIES);
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.stop());
    if (!this.browser) return;
    const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reduced.set(query?.matches ?? false);
    // a scheda nascosta i timer rallentano e nessuno sta leggendo
    const hidden = () => {
      if (document.hidden) this.stop();
    };
    document.addEventListener('visibilitychange', hidden);
    destroy.onDestroy(() => document.removeEventListener('visibilitychange', hidden));
  }

  protected setText(value: string): void {
    this.stop();
    this.text.set(value);
    this.index.set(0);
  }

  protected setWpm(value: string): void {
    this.wpm.set(clampWpm(value.trim() === '' ? NaN : Number(value)));
  }

  protected toggle(): void {
    if (this.playing()) return this.stop();
    if (this.tokens().length === 0) return;
    if (this.index() >= this.tokens().length - 1) this.index.set(0);
    this.playing.set(true);
    this.schedule();
  }

  /** Ogni passo legge le impostazioni correnti: cambiare velocità vale dalla parola successiva. */
  private schedule(): void {
    const t = this.token();
    if (!t) return this.stop();
    this.timer = setTimeout(() => {
      if (this.index() >= this.tokens().length - 1) return this.stop();
      this.index.update((i) => i + 1);
      this.schedule();
    }, delayFor(t, this.timing()));
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.playing.set(false);
  }

  private goTo(i: number): void {
    this.stop();
    this.index.set(Math.min(Math.max(0, i), Math.max(0, this.tokens().length - 1)));
  }

  protected step(delta: number): void {
    this.goTo(this.index() + delta);
  }

  protected sentence(direction: -1 | 1): void {
    this.goTo(direction < 0 ? previousSentence(this.tokens(), this.index()) : nextSentence(this.tokens(), this.index()));
  }

  protected seek(value: string): void {
    this.goTo(Number(value) - 1);
  }

  protected restart(): void {
    this.goTo(0);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key === ' ') {
      // a tasto tenuto premuto non deve avviare e fermare di continuo
      if (!event.repeat) this.toggle();
    }
    else if (event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'ArrowRight') this.step(1);
    else return;
    event.preventDefault();
  }

  protected example(): void {
    this.setText(this.i18n.t('spr.example.text'));
  }

  protected clear(): void {
    this.setText('');
  }
}
