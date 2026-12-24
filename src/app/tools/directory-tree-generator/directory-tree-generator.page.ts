// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_OPTIONS, INPUT_MODES, MARKERS, MAX_INPUT_CHARS, SORTS, STYLES, folderPaths, parseTree, renderTree,
  type ParsedTree, type TreeOptions,
} from './directory-tree-generator';
import { DTR_DICTIONARIES } from './directory-tree-generator.i18n';
import { SHARE_SCHEMA } from './directory-tree-generator.share';

const EXAMPLES = {
  it: 'progetto/src/main.ts # punto di ingresso\nprogetto/src/core/config.ts\nprogetto/src/core/util.ts\nprogetto/test/util.spec.ts\nprogetto/package.json # dipendenze\nprogetto/README.md',
  en: 'project/src/main.ts # entry point\nproject/src/core/config.ts\nproject/src/core/util.ts\nproject/test/util.spec.ts\nproject/package.json # dependencies\nproject/README.md',
};

type Choice = 'mode' | 'style' | 'sort' | 'marker';
type Flag = 'slash' | 'dirsOnly' | 'summary';

@Component({
  selector: 'app-directory-tree-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './directory-tree-generator.page.html',
  styleUrl: './directory-tree-generator.page.scss',
})
export class DirectoryTreeGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly selects: readonly { key: Choice; values: readonly string[] }[] = [
    { key: 'mode', values: INPUT_MODES },
    { key: 'style', values: STYLES },
    { key: 'sort', values: SORTS },
    { key: 'marker', values: MARKERS },
  ];
  protected readonly flags: readonly Flag[] = ['slash', 'dirsOnly', 'summary'];
  protected readonly depths = [0, 1, 2, 3, 4, 5, 6, 8, 10];
  protected readonly maxChars = MAX_INPUT_CHARS;

  protected readonly input = signal('');
  protected readonly options = signal<TreeOptions>({ ...DEFAULT_OPTIONS });
  protected readonly folderDropped = signal(0);

  protected readonly tooLong = computed(() => this.input().length > MAX_INPUT_CHARS);
  // la lettura dipende solo da testo, formato ed esclusioni: cambiare stile non la ripete
  private readonly mode = computed(() => this.options().mode);
  private readonly ignore = computed(() => this.options().ignore);
  private readonly parsed = computed<ParsedTree>(() => parseTree(this.tooLong() ? '' : this.input(), this.mode(), this.ignore()));
  protected readonly tree = computed(() => renderTree(this.parsed(), this.options()));
  protected readonly stats = computed(() => this.i18n.t('dtr.stats', { dirs: this.tree().dirs, files: this.tree().files }));
  protected readonly output = computed(() => {
    const { text } = this.tree();
    return text && this.options().summary ? `${text}\n${this.stats()}\n` : text;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    // il nome della radice è un nome di cartella: resta fuori dal link
    const { root: _root, ...settings } = this.options();
    return settings;
  };

  constructor() {
    this.i18n.register(DTR_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    this.options.update((o) => ({ ...o, ...(data as Partial<TreeOptions>) }));
  }

  protected setChoice(key: Choice, value: string): void {
    this.options.update((o) => ({ ...o, [key]: value }) as TreeOptions);
  }

  protected setText(key: 'root' | 'ignore', value: string): void {
    this.options.update((o) => ({ ...o, [key]: value }));
  }

  protected setDepth(value: string): void {
    this.options.update((o) => ({ ...o, depth: Number(value) }));
  }

  protected setFlag(key: Flag, value: boolean): void {
    this.options.update((o) => ({ ...o, [key]: value }));
  }

  protected setInput(value: string): void {
    this.folderDropped.set(0);
    this.input.set(value);
  }

  protected onFolder(event: Event): void {
    const field = event.target as HTMLInputElement;
    const paths = Array.from(field.files ?? [], (f) => f.webkitRelativePath || f.name);
    field.value = ''; // permette di scegliere di nuovo la stessa cartella
    if (!paths.length) return;
    const { text, dropped } = folderPaths(paths, this.options().ignore);
    this.setChoice('mode', 'paths');
    this.input.set(text);
    this.folderDropped.set(dropped);
  }

  protected loadExample(): void {
    this.setChoice('mode', 'auto');
    this.setInput(EXAMPLES[this.i18n.lang() === 'it' ? 'it' : 'en']);
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.i18n.lang() === 'it' ? 'albero.txt' : 'tree.txt', 'text/plain;charset=utf-8');
  }
}
