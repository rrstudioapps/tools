// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  BULLETS, DEFAULT_OPTIONS, EMPHASIS, FENCES, HEADING_STYLES, IMAGE_MODES, LINK_STYLES, MAX_INPUT_CHARS, htmlToMarkdown, pickPaste,
  type Conversion, type MarkdownOptions,
} from './html-to-markdown';
import { H2M_DICTIONARIES } from './html-to-markdown.i18n';
import { SHARE_SCHEMA } from './html-to-markdown.share';

@Component({
  selector: 'app-html-to-markdown',
  imports: [CopyButton, FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './html-to-markdown.page.html',
  styleUrl: './html-to-markdown.page.scss',
})
export class HtmlToMarkdownPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly selects = [
    { key: 'headings', values: HEADING_STYLES },
    { key: 'bullet', values: BULLETS },
    { key: 'emphasis', values: EMPHASIS },
    { key: 'fence', values: FENCES },
    { key: 'links', values: LINK_STYLES },
    { key: 'images', values: IMAGE_MODES },
  ] as const;

  protected readonly input = signal('');
  protected readonly options = signal<MarkdownOptions>({ ...DEFAULT_OPTIONS });
  protected readonly fileError = signal(false);

  protected readonly tooLong = computed(() => this.input().length > MAX_INPUT_CHARS);
  private readonly conversion = computed<Conversion>(() => {
    const html = this.input();
    // DOMParser esiste solo nel browser
    if (!this.browser || !html.trim() || this.tooLong()) return { markdown: '', skippedImages: 0 };
    return htmlToMarkdown(html, this.options());
  });
  protected readonly output = computed(() => this.conversion().markdown);
  protected readonly skipped = computed(() => this.conversion().skippedImages);
  protected readonly stats = computed(() => {
    const out = this.output();
    return out ? this.i18n.t('h2m.stats', { lines: out.trimEnd().split('\n').length, chars: out.length }) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.options() });

  constructor() {
    this.i18n.register(H2M_DICTIONARIES);
  }

  protected setOption(key: keyof MarkdownOptions, value: string): void {
    this.options.update((o) => ({ ...o, [key]: value }) as MarkdownOptions);
  }

  protected restoreShared(data: ShareData): void {
    this.options.update((o) => ({ ...o, ...(data as Partial<MarkdownOptions>) }));
  }

  /** Incollando testo formattato (da una pagina, Word, Docs) si prende il suo HTML al posto del testo semplice. */
  protected onPaste(event: ClipboardEvent): void {
    const data = event.clipboardData;
    if (!data) return;
    const html = pickPaste(data.getData('text/html'), data.getData('text/plain'));
    if (html === null) return;
    event.preventDefault();
    const area = event.target as HTMLTextAreaElement;
    area.setRangeText(html, area.selectionStart, area.selectionEnd, 'end');
    this.input.set(area.value);
  }

  protected async load(file: File): Promise<void> {
    this.fileError.set(false);
    // un carattere occupa al massimo 4 byte: oltre, il file è di sicuro troppo lungo
    if (file.size > MAX_INPUT_CHARS * 4) return this.fileError.set(true);
    try {
      this.input.set(await file.text());
    } catch {
      this.fileError.set(true);
    }
  }

  protected clear(): void {
    this.input.set('');
    this.fileError.set(false);
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.i18n.lang() === 'it' ? 'documento.md' : 'document.md', 'text/markdown;charset=utf-8');
  }
}
