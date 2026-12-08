// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_INPUT, sizeStats, transform, type Action, type IndentUnit, type Lang } from './code-minifier';
import { CMIN_DICTIONARIES } from './code-minifier.i18n';
import { SHARE_SCHEMA } from './code-minifier.share';

const SAMPLE_CSS = `/* Pulsante principale */
.btn {
  margin : 0px auto;
  padding: 0.50em 1.0em;
  color: #ffffff;
  background: url( "img/bg.png" ) no-repeat;
  width: calc(100% - 2 * 10px);
}

.btn:hover { opacity: 0.80; }

@media (min-width: 600px) {
  .btn { padding: 1em 2em; }
}
`;

const SAMPLE_HTML = `<!DOCTYPE html>
<html lang="it">
  <head>
    <meta charset="utf-8">
    <title>Esempio</title>
  </head>
  <body>
    <!-- intestazione -->
    <div class="box">
      <p>  Ciao   <b>mondo</b>   e   <i>buona giornata</i>.  </p>
      <pre>  testo
     con spazi  </pre>
    </div>
  </body>
</html>
`;

@Component({
  selector: 'app-code-minifier',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './code-minifier.page.html',
  styleUrl: './code-minifier.page.scss',
})
export class CodeMinifierPage {
  protected readonly i18n = inject(I18nService);

  protected readonly lang = signal<Lang>('css');
  protected readonly action = signal<Action>('minify');
  protected readonly indent = signal<IndentUnit>('2');
  protected readonly input = signal('');

  protected readonly langs = computed<SegmentOption<Lang>[]>(() => [
    { value: 'css', label: 'CSS' },
    { value: 'html', label: 'HTML' },
  ]);
  protected readonly actions = computed<SegmentOption<Action>[]>(() => [
    { value: 'minify', label: this.i18n.t('cmin.action.minify') },
    { value: 'beautify', label: this.i18n.t('cmin.action.beautify') },
  ]);
  protected readonly indents = computed<SegmentOption<IndentUnit>[]>(() => [
    { value: '2', label: this.i18n.t('cmin.indent.2') },
    { value: '4', label: this.i18n.t('cmin.indent.4') },
    { value: 'tab', label: this.i18n.t('cmin.indent.tab') },
  ]);

  protected readonly tooBig = computed(() => this.input().length > MAX_INPUT);
  protected readonly output = computed(() => transform(this.lang(), this.action(), this.input(), this.indent()));
  protected readonly stats = computed(() => sizeStats(this.input(), this.output()));
  /** Differenza in byte con il segno già scelto: «risparmiati» se positiva, «in più» se negativa. */
  protected readonly savedAbs = computed(() => Math.abs(this.stats().saved));
  protected readonly percentText = computed(() => this.stats().percent.toLocaleString(this.i18n.locale(), { maximumFractionDigits: 1 }));
  protected readonly fileName = computed(() => {
    const ext = this.lang();
    return this.action() === 'minify' ? `code.min.${ext}` : `code.${ext}`;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ lang: this.lang(), action: this.action(), indent: this.indent() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['lang'] === 'css' || s['lang'] === 'html') this.lang.set(s['lang']);
    if (s['action'] === 'minify' || s['action'] === 'beautify') this.action.set(s['action']);
    if (s['indent'] === '2' || s['indent'] === '4' || s['indent'] === 'tab') this.indent.set(s['indent']);
  }

  constructor() {
    this.i18n.register(CMIN_DICTIONARIES);
  }

  protected loadSample(): void {
    this.input.set(this.lang() === 'css' ? SAMPLE_CSS : SAMPLE_HTML);
  }

  protected clear(): void {
    this.input.set('');
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.fileName(), this.lang() === 'css' ? 'text/css' : 'text/html');
  }
}
