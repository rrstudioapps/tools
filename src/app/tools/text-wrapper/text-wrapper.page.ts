// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { saveBytes } from '../../shared/download';
import { SHARE_SCHEMA } from './text-wrapper.share';
import { TWR_DICTIONARIES } from './text-wrapper.i18n';
import {
  MAX_INDENT, MAX_INPUT, MAX_WIDTH, OPERATIONS, affixLines, joinLines, maxLineWidth, parseCount, unescapeSeparator, wrapText,
  type Operation,
} from './text-wrapper';

type ErrKind = 'width' | 'indent' | 'indentWide' | 'long';

@Component({
  selector: 'app-text-wrapper',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './text-wrapper.page.html',
  styleUrl: './text-wrapper.page.scss',
})
export class TextWrapperPage {
  protected readonly i18n = inject(I18nService);

  protected readonly op = signal<Operation>('wrap');
  protected readonly ops = computed<SegmentOption<Operation>[]>(() =>
    OPERATIONS.map((value) => ({ value, label: this.i18n.t('twr.op.' + value) })),
  );
  protected readonly text = signal('');

  // a capo e giustificazione
  protected readonly width = signal('72');
  protected readonly indent = signal('0');
  protected readonly hanging = signal('0');
  protected readonly wide = signal(true);
  protected readonly breakWords = signal(true);
  protected readonly reflow = signal(true);
  // unione
  protected readonly separator = signal(' ');
  protected readonly trim = signal(true);
  protected readonly skipEmpty = signal(true);
  protected readonly keepParagraphs = signal(false);
  // rientri e prefissi
  protected readonly prefix = signal('');
  protected readonly suffix = signal('');
  protected readonly add = signal('0');
  protected readonly remove = signal('0');
  protected readonly tab = signal(false);
  protected readonly skipBlank = signal(true);

  protected readonly wrapping = computed(() => this.op() === 'wrap' || this.op() === 'justify');

  private readonly widthValue = computed(() => parseCount(this.width(), 1, MAX_WIDTH));
  private readonly indentValue = computed(() => parseCount(this.indent(), 0, MAX_INDENT));
  private readonly hangingValue = computed(() => parseCount(this.hanging(), 0, MAX_INDENT));
  private readonly addValue = computed(() => parseCount(this.add(), 0, MAX_INDENT));
  private readonly removeValue = computed(() => parseCount(this.remove(), 0, MAX_INDENT));

  protected readonly error = computed<ErrKind | null>(() => {
    if (this.text().length > MAX_INPUT) return 'long';
    if (this.wrapping()) {
      const w = this.widthValue();
      const i = this.indentValue();
      const h = this.hangingValue();
      if (w === null) return 'width';
      if (i === null || h === null) return 'indent';
      if (i >= w || h >= w) return 'indentWide';
    } else if (this.op() === 'affix' && (this.addValue() === null || this.removeValue() === null)) return 'indent';
    return null;
  });
  protected readonly errorText = computed(() => {
    const e = this.error();
    return e ? this.i18n.t('twr.err.' + e, { max: MAX_INPUT }) : '';
  });

  protected readonly output = computed(() => {
    if (this.error() || this.text() === '') return '';
    switch (this.op()) {
      case 'join':
        return joinLines(this.text(), {
          separator: unescapeSeparator(this.separator()),
          trim: this.trim(),
          skipEmpty: this.skipEmpty(),
          keepParagraphs: this.keepParagraphs(),
        });
      case 'affix':
        return affixLines(this.text(), {
          prefix: this.prefix(),
          suffix: this.suffix(),
          add: this.addValue()!,
          tab: this.tab(),
          remove: this.removeValue()!,
          skipEmpty: this.skipBlank(),
        });
      default:
        return wrapText(
          this.text(),
          {
            width: this.widthValue()!,
            wide: this.wide(),
            breakWords: this.breakWords(),
            reflow: this.reflow(),
            indent: this.indentValue()!,
            hanging: this.hangingValue()!,
          },
          this.op() === 'justify',
        );
    }
  });

  protected readonly stats = computed(() => {
    const out = this.output();
    return out === '' ? '' : this.i18n.t('twr.stats', { lines: out.split('\n').length, max: maxLineWidth(out, this.wide()) });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    op: this.op(),
    width: this.width().slice(0, 6),
    indent: this.indent().slice(0, 6),
    hanging: this.hanging().slice(0, 6),
    wide: this.wide(),
    breakWords: this.breakWords(),
    reflow: this.reflow(),
    separator: this.separator().slice(0, 100),
    trim: this.trim(),
    skipEmpty: this.skipEmpty(),
    keepParagraphs: this.keepParagraphs(),
    prefix: this.prefix().slice(0, 200),
    suffix: this.suffix().slice(0, 200),
    add: this.add().slice(0, 6),
    remove: this.remove().slice(0, 6),
    tab: this.tab(),
    skipBlank: this.skipBlank(),
  });

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const op = OPERATIONS.find((o) => o === s['op']);
    if (op) this.op.set(op);
    const texts = {
      width: this.width, indent: this.indent, hanging: this.hanging, separator: this.separator,
      prefix: this.prefix, suffix: this.suffix, add: this.add, remove: this.remove,
    };
    for (const [key, target] of Object.entries(texts)) {
      const v = s[key];
      if (typeof v === 'string') target.set(v);
    }
    const flags = {
      wide: this.wide, breakWords: this.breakWords, reflow: this.reflow, trim: this.trim,
      skipEmpty: this.skipEmpty, keepParagraphs: this.keepParagraphs, tab: this.tab, skipBlank: this.skipBlank,
    };
    for (const [key, target] of Object.entries(flags)) {
      const v = s[key];
      if (typeof v === 'boolean') target.set(v);
    }
  }

  constructor() {
    this.i18n.register(TWR_DICTIONARIES);
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.i18n.t('twr.filename'), 'text/plain;charset=utf-8');
  }
}
