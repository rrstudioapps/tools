// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  BASELINE, FONTS, MAX_SHARED_TEXT, MAX_TEXT, MAX_WORDS, MIN_WORDS, PALETTES, countWords, layoutCloud, toSvg, transformOf,
  type Font, type Palette, type Rotation, type Shape, type StopChoice,
} from './word-cloud';
import { WORD_CLOUD_DICTIONARIES } from './word-cloud.i18n';
import { canvasMeasure, cloudToPng } from './word-cloud.render';
import { SHARE_SCHEMA } from './word-cloud.share';

/** Oltre questa dimensione il file non viene letto (in UTF-8 un carattere occupa fino a 4 byte). */
const MAX_FILE_BYTES = MAX_TEXT * 4;

@Component({
  selector: 'app-word-cloud',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-cloud.page.html',
  styleUrl: './word-cloud.page.scss',
})
export class WordCloudPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly text = signal('');
  protected readonly stop = signal<StopChoice>('auto');
  protected readonly exclude = signal('');
  protected readonly maxWords = signal(80);
  protected readonly shape = signal<Shape>('landscape');
  protected readonly palette = signal<Palette>('ocean');
  protected readonly font = signal<Font>('sans');
  protected readonly rotation = signal<Rotation>('some');
  protected readonly seed = signal(1);
  protected readonly transparent = signal(false);
  protected readonly error = signal('');

  protected readonly maxText = MAX_TEXT;
  protected readonly minWords = MIN_WORDS;
  protected readonly limitWords = MAX_WORDS;
  protected readonly maxShared = MAX_SHARED_TEXT;
  protected readonly baseline = BASELINE;
  protected readonly transformOf = transformOf;
  protected readonly stops: readonly StopChoice[] = ['auto', 'it', 'en', 'none'];
  protected readonly shapes: readonly Shape[] = ['landscape', 'square', 'portrait'];
  protected readonly palettes: readonly Palette[] = ['ink', 'ocean', 'sunset', 'forest', 'night'];
  protected readonly fonts: readonly Font[] = ['sans', 'serif', 'mono'];
  protected readonly rotations: readonly Rotation[] = ['none', 'some', 'many'];

  private readonly counted = computed(() =>
    countWords(this.text(), { stop: this.stop(), exclude: this.exclude(), maxWords: this.maxWords() }),
  );
  protected readonly items = computed(() => this.counted().items);
  /** La disposizione misura le parole sul canvas: solo nel browser. */
  protected readonly cloud = computed(() => {
    const items = this.items();
    if (!this.browser || items.length === 0) return null;
    const opts = { shape: this.shape(), palette: this.palette(), rotation: this.rotation(), seed: this.seed() };
    return layoutCloud(items, opts, canvasMeasure(this.font()));
  });
  protected readonly background = computed(() => (this.transparent() ? 'none' : PALETTES[this.palette()].bg));
  protected readonly fontFamily = computed(() => FONTS[this.font()]);
  protected readonly info = computed(() => {
    const cloud = this.cloud();
    if (!cloud) return '';
    const lang = this.counted().lang;
    const parts = [this.i18n.t('wcl.info', { n: cloud.words.length, total: this.counted().distinct })];
    if (this.stop() === 'auto' && lang) parts.push(this.i18n.t('wcl.info.' + lang));
    if (cloud.skipped) parts.push(this.i18n.t('wcl.info.skipped', { n: cloud.skipped }));
    return parts.join(' · ');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    // un testo troppo lungo non entra nel link: meglio niente che tagliato
    text: this.text().length <= MAX_SHARED_TEXT ? this.text() : '',
    stop: this.stop(),
    exclude: this.exclude().slice(0, 500),
    max: this.maxWords(),
    shape: this.shape(),
    palette: this.palette(),
    font: this.font(),
    rotation: this.rotation(),
    seed: this.seed(),
    transparent: this.transparent(),
  });

  constructor() {
    this.i18n.register(WORD_CLOUD_DICTIONARIES);
  }

  protected setText(text: string): void {
    this.error.set('');
    this.text.set(text.slice(0, MAX_TEXT));
  }

  protected example(): void {
    this.setText(this.i18n.t('wcl.example.text'));
  }

  protected async onFile(file: File): Promise<void> {
    if (file.size > MAX_FILE_BYTES) {
      this.error.set(this.i18n.t('wcl.err.size'));
      return;
    }
    try {
      const content = await file.text();
      if (content.includes('\u0000')) this.error.set(this.i18n.t('wcl.err.file'));
      else this.setText(content);
    } catch {
      this.error.set(this.i18n.t('wcl.err.file'));
    }
  }

  protected setMax(raw: string): void {
    this.maxWords.set(clamp(raw, MIN_WORDS, MAX_WORDS, 80));
  }

  protected setSeed(raw: string): void {
    this.seed.set(clamp(raw, 1, 999999, 1));
  }

  protected reshuffle(): void {
    let next = this.seed();
    while (next === this.seed()) next = 1 + Math.floor(Math.random() * 999999);
    this.seed.set(next);
  }

  protected clear(): void {
    this.setText('');
    this.exclude.set('');
  }

  protected downloadSvg(): void {
    const cloud = this.cloud();
    if (!cloud) return;
    const svg = toSvg(cloud, this.palette(), this.font(), this.transparent());
    saveBytes(new TextEncoder().encode(svg), this.fileName('svg'), 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    const cloud = this.cloud();
    if (!cloud) return;
    this.error.set('');
    try {
      saveBytes(await cloudToPng(cloud, this.palette(), this.font(), this.transparent()), this.fileName('png'), 'image/png');
    } catch {
      this.error.set(this.i18n.t('wcl.err.png'));
    }
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const pick = <T extends string>(key: string, list: readonly T[], set: (v: T) => void) => {
      const v = list.find((x) => x === s[key]);
      if (v !== undefined) set(v);
    };
    if (typeof s['text'] === 'string' && s['text']) this.setText(s['text']);
    if (typeof s['exclude'] === 'string') this.exclude.set(s['exclude']);
    if (typeof s['max'] === 'number') this.maxWords.set(s['max']);
    if (typeof s['seed'] === 'number') this.seed.set(s['seed']);
    if (typeof s['transparent'] === 'boolean') this.transparent.set(s['transparent']);
    pick('stop', this.stops, (v) => this.stop.set(v));
    pick('shape', this.shapes, (v) => this.shape.set(v));
    pick('palette', this.palettes, (v) => this.palette.set(v));
    pick('font', this.fonts, (v) => this.font.set(v));
    pick('rotation', this.rotations, (v) => this.rotation.set(v));
  }

  private fileName(ext: string): string {
    return `${this.i18n.t('wcl.file')}.${ext}`;
  }
}

function clamp(raw: string, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(raw));
  return raw.trim() && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
