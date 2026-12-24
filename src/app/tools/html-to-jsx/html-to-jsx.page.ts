// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { DEFAULT_OPTIONS, MAX_INPUT_CHARS, componentName, htmlToJsx, type JsxOptions, type JsxResult } from './html-to-jsx';
import { HJX_DICTIONARIES } from './html-to-jsx.i18n';
import { SHARE_SCHEMA } from './html-to-jsx.share';

const EXAMPLE = `<!-- card -->
<div class="card" style="margin-top: 8px; -webkit-user-select: none">
  <label for="email">Email</label>
  <input type="email" id="email" value="ada@example.com" tabindex="1" required>
  <svg viewbox="0 0 24 24" width="24"><path stroke-width="2" d="M4 12h16"/></svg>
</div>`;

type Flag = 'component' | 'spreadProps' | 'typescript' | 'comments';

@Component({
  selector: 'app-html-to-jsx',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './html-to-jsx.page.html',
  styleUrl: './html-to-jsx.page.scss',
})
export class HtmlToJsxPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly options = signal<JsxOptions>({ ...DEFAULT_OPTIONS });
  protected readonly fileError = signal(false);
  protected readonly maxChars = MAX_INPUT_CHARS;

  protected readonly tooLong = computed(() => this.input().length > MAX_INPUT_CHARS);
  private readonly result = computed<JsxResult>(() => (this.tooLong() ? { code: '', warnings: [] } : htmlToJsx(this.input(), this.options())));
  protected readonly output = computed(() => this.result().code);
  protected readonly warnings = computed(() => this.result().warnings);
  protected readonly stats = computed(() => {
    const out = this.output();
    return this.i18n.t('hjx.stats', { lines: out.trimEnd().split('\n').length, chars: out.length });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.options() });

  constructor() {
    this.i18n.register(HJX_DICTIONARIES);
  }

  protected setFlag(key: Flag, value: boolean): void {
    this.options.update((o) => ({ ...o, [key]: value }));
  }

  protected setName(name: string): void {
    this.options.update((o) => ({ ...o, name }));
  }

  protected setIndent(value: string): void {
    this.options.update((o) => ({ ...o, indent: value === '4' ? 4 : 2 }));
  }

  protected restoreShared(data: ShareData): void {
    this.options.update((o) => ({ ...o, ...(data as Partial<JsxOptions>) }));
  }

  protected loadExample(): void {
    this.fileError.set(false);
    this.input.set(EXAMPLE);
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
    const { component, typescript, name } = this.options();
    const file = component ? componentName(name) : 'snippet';
    saveBytes(new TextEncoder().encode(this.output()), `${file}.${typescript ? 'tsx' : 'jsx'}`, 'text/plain;charset=utf-8');
  }
}
