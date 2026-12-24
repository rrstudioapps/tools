// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_TEXT, MAX_WIDTH, MIN_WIDTH, SOFT_HYPHEN, joinText, stats, tokenize, wrapText } from './italian-hyphenation';
import { SHARE_SCHEMA } from './italian-hyphenation.share';
import { IHY_DICTIONARIES } from './italian-hyphenation.i18n';

type View = 'split' | 'soft' | 'wrap';
type Sep = 'hyphen' | 'dot' | 'bar';

const SEPARATORS: Record<Sep, string> = { hyphen: '-', dot: '·', bar: '|' };
const MAX_ROWS = 200;

@Component({
  selector: 'app-italian-hyphenation',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './italian-hyphenation.page.html',
  styleUrl: './italian-hyphenation.page.scss',
})
export class ItalianHyphenationPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxText = MAX_TEXT;
  protected readonly minWidth = MIN_WIDTH;
  protected readonly maxWidth = MAX_WIDTH;
  protected readonly maxRows = MAX_ROWS;

  protected readonly text = signal('');
  protected readonly view = signal<View>('split');
  protected readonly sep = signal<Sep>('hyphen');
  protected readonly width = signal(40);

  protected readonly views = computed<SegmentOption<View>[]>(() => [
    { value: 'split', label: this.i18n.t('ihy.view.split') },
    { value: 'soft', label: this.i18n.t('ihy.view.soft') },
    { value: 'wrap', label: this.i18n.t('ihy.view.wrap') },
  ]);
  protected readonly seps = computed<SegmentOption<Sep>[]>(() => [
    { value: 'hyphen', label: this.i18n.t('ihy.sep.hyphen') },
    { value: 'dot', label: this.i18n.t('ihy.sep.dot') },
    { value: 'bar', label: this.i18n.t('ihy.sep.bar') },
  ]);

  private readonly tokens = computed(() => tokenize(this.text()));
  protected readonly stats = computed(() => stats(this.tokens()));
  protected readonly rows = computed(() => this.stats().rows.slice(0, MAX_ROWS));
  protected readonly wrapped = computed(() => wrapText(this.text(), this.width()));
  protected readonly output = computed(() => {
    if (this.stats().words === 0) return '';
    switch (this.view()) {
      case 'split':
        return joinText(this.tokens(), SEPARATORS[this.sep()]);
      case 'soft':
        return joinText(this.tokens(), SOFT_HYPHEN);
      case 'wrap':
        return this.wrapped().text;
    }
  });
  protected readonly softCount = computed(() => this.stats().words ? joinText(this.tokens(), SOFT_HYPHEN).split(SOFT_HYPHEN).length - 1 : 0);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    text: this.text().slice(0, 2000),
    view: this.view(),
    sep: this.sep(),
    width: this.width(),
  });

  constructor() {
    this.i18n.register(IHY_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{ text: string; view: View; sep: Sep; width: number }>;
    if (s.text !== undefined) this.text.set(s.text);
    if (s.view) this.view.set(s.view);
    if (s.sep) this.sep.set(s.sep);
    if (s.width) this.width.set(s.width);
  }

  protected setWidth(raw: string): void {
    const n = Math.floor(Number(raw));
    if (n >= MIN_WIDTH && n <= MAX_WIDTH) this.width.set(n);
  }
}
