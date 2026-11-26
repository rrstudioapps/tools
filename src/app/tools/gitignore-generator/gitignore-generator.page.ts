// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_EDITORCONFIG, GIG_GROUPS, GIG_TEMPLATES, buildEditorConfig, clampIndent, mergeGitignore,
  type Charset, type EndOfLine, type GigGroup, type GigTemplate, type IndentStyle,
} from './gitignore-generator';
import { GIG_DICTIONARIES } from './gitignore-generator.i18n';
import { SHARE_SCHEMA } from './gitignore-generator.share';

@Component({
  selector: 'app-gitignore-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gitignore-generator.page.html',
  styleUrl: './gitignore-generator.page.scss',
})
export class GitignoreGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly ids = signal<string[]>([]);
  protected readonly search = signal('');
  protected readonly extra = signal('');

  protected readonly withEc = signal(false);
  protected readonly root = signal(DEFAULT_EDITORCONFIG.root);
  protected readonly indentStyle = signal<IndentStyle>(DEFAULT_EDITORCONFIG.indentStyle);
  protected readonly indentSize = signal(DEFAULT_EDITORCONFIG.indentSize);
  protected readonly endOfLine = signal<EndOfLine>(DEFAULT_EDITORCONFIG.endOfLine);
  protected readonly charset = signal<Charset>(DEFAULT_EDITORCONFIG.charset);
  protected readonly trimTrailing = signal(DEFAULT_EDITORCONFIG.trimTrailing);
  protected readonly finalNewline = signal(DEFAULT_EDITORCONFIG.finalNewline);
  protected readonly markdownKeepSpaces = signal(DEFAULT_EDITORCONFIG.markdownKeepSpaces);
  protected readonly makefileTabs = signal(DEFAULT_EDITORCONFIG.makefileTabs);

  protected readonly sizes = [2, 3, 4, 8];
  protected readonly eols: EndOfLine[] = ['lf', 'crlf', 'cr'];
  protected readonly charsets: Charset[] = ['utf-8', 'utf-8-bom', 'latin1', 'utf-16be', 'utf-16le'];

  /** Gruppi con i modelli che passano il filtro di ricerca. */
  protected readonly groups = computed(() => {
    const q = this.search().trim().toLowerCase();
    return GIG_GROUPS.map((g) => ({
      group: g,
      items: GIG_TEMPLATES.filter((x) => x.group === g && (q === '' || x.name.toLowerCase().includes(q) || x.id.includes(q))),
    })).filter((g) => g.items.length > 0);
  });

  private readonly merged = computed(() => mergeGitignore(this.ids(), this.extra()));
  protected readonly gitignore = computed(() => this.merged().text);
  protected readonly duplicates = computed(() => this.merged().duplicates);
  protected readonly lineCount = computed(() => (this.gitignore() === '' ? 0 : this.gitignore().split('\n').length - 1));
  protected readonly editorconfig = computed(() =>
    buildEditorConfig({
      root: this.root(), indentStyle: this.indentStyle(), indentSize: this.indentSize(), endOfLine: this.endOfLine(),
      charset: this.charset(), trimTrailing: this.trimTrailing(), finalNewline: this.finalNewline(),
      markdownKeepSpaces: this.markdownKeepSpaces(), makefileTabs: this.makefileTabs(),
    }),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    ids: this.ids, extra: this.extra, withEc: this.withEc, root: this.root, indentStyle: this.indentStyle, indentSize: this.indentSize,
    endOfLine: this.endOfLine, charset: this.charset, trimTrailing: this.trimTrailing, finalNewline: this.finalNewline,
    markdownKeepSpaces: this.markdownKeepSpaces, makefileTabs: this.makefileTabs,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(GIG_DICTIONARIES);
  }

  protected groupLabel(g: GigGroup): string {
    return this.i18n.t('gig.group.' + g);
  }

  protected isOn(tpl: GigTemplate): boolean {
    return this.ids().includes(tpl.id);
  }

  protected toggle(tpl: GigTemplate, on: boolean): void {
    this.ids.update((list) => (on ? (list.includes(tpl.id) ? list : [...list, tpl.id]) : list.filter((x) => x !== tpl.id)));
  }

  protected clear(): void {
    this.ids.set([]);
    this.extra.set('');
    this.search.set('');
  }

  protected setSize(text: string): void {
    this.indentSize.set(clampIndent(Number(text)));
  }

  protected downloadGitignore(): void {
    saveBytes(new TextEncoder().encode(this.gitignore()), '.gitignore', 'text/plain;charset=utf-8');
  }

  protected downloadEditorconfig(): void {
    saveBytes(new TextEncoder().encode(this.editorconfig()), '.editorconfig', 'text/plain;charset=utf-8');
  }
}
