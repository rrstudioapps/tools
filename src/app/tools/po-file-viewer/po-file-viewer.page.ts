// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { POF_DICTIONARIES } from './po-file-viewer.i18n';
import { SHARE_SCHEMA } from './po-file-viewer.share';
import {
  MAX_BYTES, SAMPLE_PO, applyEdit, checkEntry, computeStats, formCount, isChanged, isFuzzy, matchesSearch, parsePo, parsePoBytes,
  serializePo, statusOf, toCsv, type Edit, type Issue, type PoEntry, type PoFile,
} from './po-file-viewer';

const FILTERS = ['all', 'untranslated', 'fuzzy', 'translated', 'issues', 'obsolete'] as const;
type Filter = (typeof FILTERS)[number];
const PAGE_SIZE = 40;

interface Loaded {
  file: PoFile;
  name: string;
}

@Component({
  selector: 'app-po-file-viewer',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './po-file-viewer.page.html',
  styleUrl: './po-file-viewer.page.scss',
  host: { '(window:beforeunload)': 'onUnload($event)' },
})
export class PoFileViewerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly filters = FILTERS;
  protected readonly pasted = signal('');
  protected readonly error = signal('');
  protected readonly loaded = signal<Loaded | null>(null);
  private readonly edits = signal<ReadonlyMap<number, Edit>>(new Map());
  private readonly saved = signal<ReadonlyMap<number, Edit>>(new Map());
  protected readonly filter = signal<Filter>('all');
  protected readonly query = signal('');
  private readonly page = signal(0);
  protected readonly protect = signal(true);

  /** Voci con le modifiche applicate; la copia di una voce si riusa finché la sua modifica non cambia. */
  private readonly applied = new WeakMap<Edit, PoEntry>();
  private readonly checked = new WeakMap<PoEntry, Issue[]>();

  protected readonly entries = computed<PoEntry[]>(() => {
    const doc = this.loaded();
    const edits = this.edits();
    if (!doc) return [];
    return doc.file.entries.map((e) => {
      const edit = edits.get(e.id);
      if (!edit) return e;
      let out = this.applied.get(edit);
      if (!out) this.applied.set(edit, (out = applyEdit(e, edit)));
      return out;
    });
  });
  protected readonly stats = computed(() => computeStats(this.entries()));
  protected readonly issueCount = computed(() => this.entries().filter((e) => this.issuesOf(e).length > 0).length);
  protected readonly unsaved = computed(() => {
    const now = this.edits();
    const before = this.saved();
    return new Set([...now.keys(), ...before.keys()].filter((id) => now.get(id) !== before.get(id))).size;
  });

  /** Indici delle voci in elenco: si ricalcolano solo cambiando filtro o ricerca, così una voce non sparisce mentre la si scrive. */
  private readonly listed = computed(() => {
    const filter = this.filter();
    const query = this.query();
    this.loaded();
    return untracked(() =>
      this.entries()
        .filter((e) => {
          if (filter === 'issues' && this.issuesOf(e).length === 0) return false;
          if (filter !== 'all' && filter !== 'issues' && statusOf(e) !== filter) return false;
          return matchesSearch(e, query);
        })
        .map((e) => e.id),
    );
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.listed().length / PAGE_SIZE)));
  protected readonly current = computed(() => Math.min(this.page(), this.pages() - 1));
  protected readonly rows = computed(() => {
    const entries = this.entries();
    const doc = this.loaded();
    if (!doc) return [];
    return this.listed()
      .slice(this.current() * PAGE_SIZE, (this.current() + 1) * PAGE_SIZE)
      .filter((id) => id < entries.length)
      .map((id) => {
        const e = entries[id];
        const count = formCount(doc.file.entries[id], doc.file.plural);
        return {
          e,
          status: statusOf(e),
          fuzzy: isFuzzy(e),
          issues: this.issuesOf(e),
          forms: Array.from({ length: count }, (_, i) => ({
            i,
            value: e.msgstr[i] ?? '',
            examples: e.msgidPlural === null ? '' : this.exampleText(doc.file.pluralExamples[i] ?? []),
          })),
        };
      });
  });
  protected readonly foundText = computed(() => {
    const n = this.listed().length;
    return n === 0 ? this.i18n.t('pof.found.none') : n === 1 ? this.i18n.t('pof.found.one') : this.i18n.t('pof.found', { n: this.number(n) });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ filter: this.filter(), protect: this.protect() });
  protected restoreShared(data: ShareData): void {
    const f = FILTERS.find((x) => x === data['filter']);
    if (f) this.filter.set(f);
    if (typeof data['protect'] === 'boolean') this.protect.set(data['protect']);
  }

  /** Numero dell'ultima lettura chiesta: un file che arriva in ritardo non sovrascrive quello scelto dopo. */
  private request = 0;

  constructor() {
    this.i18n.register(POF_DICTIONARIES);
  }

  protected async openFile(file: File): Promise<void> {
    if (!this.mayDiscard()) return;
    const id = ++this.request;
    if (file.size > MAX_BYTES) return this.fail('pof.err.size');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id === this.request) this.show(parsePoBytes(bytes), file.name);
    } catch {
      if (id === this.request) this.fail('pof.err.read');
    }
  }

  protected openPasted(): void {
    const text = this.pasted();
    if (!text.trim() || !this.mayDiscard()) return;
    this.request++;
    if (text.length > MAX_BYTES) return this.fail('pof.err.size');
    this.show(parsePo(text), '');
  }

  protected loadExample(): void {
    if (!this.mayDiscard()) return;
    this.request++;
    this.pasted.set(SAMPLE_PO);
    this.show(parsePo(SAMPLE_PO), '');
  }

  protected clear(): void {
    if (!this.mayDiscard()) return;
    this.request++;
    this.pasted.set('');
    this.query.set('');
    this.error.set('');
    this.reset(null);
  }

  protected setFilter(value: string): void {
    this.filter.set(FILTERS.find((x) => x === value) ?? 'all');
    this.page.set(0);
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.page.set(0);
  }

  protected goTo(page: number): void {
    this.page.set(Math.max(0, Math.min(page, this.pages() - 1)));
  }

  protected setText(id: number, form: number, value: string): void {
    this.change(id, (edit) => ({ ...edit, msgstr: edit.msgstr.map((s, i) => (i === form ? value : s)) }));
  }

  protected setFuzzy(id: number, fuzzy: boolean): void {
    this.change(id, (edit) => ({ ...edit, fuzzy }));
  }

  protected savePo(): void {
    const doc = this.loaded();
    if (!doc) return;
    const edits = this.edits();
    saveBytes(new TextEncoder().encode(serializePo(doc.file, edits)), this.fileName(doc), 'text/x-gettext-translation;charset=utf-8');
    this.saved.set(edits);
  }

  protected saveCsv(): void {
    const doc = this.loaded();
    if (!doc) return;
    // il BOM fa riconoscere l'UTF-8 ai fogli di calcolo
    const data = new TextEncoder().encode('\ufeff' + toCsv(this.entries(), this.protect()));
    saveBytes(data, this.fileName(doc).replace(/\.pot?$/i, '') + '.csv', 'text/csv;charset=utf-8');
  }

  protected issueText(issue: Issue): string {
    const text = this.i18n.t('pof.issue.' + issue.kind, { detail: issue.detail });
    return issue.form < 0 ? text : `${this.i18n.t('pof.issue.form', { i: issue.form })} ${text}`;
  }

  protected number(n: number): string {
    return new Intl.NumberFormat(this.i18n.locale()).format(n);
  }

  protected onUnload(e: Event): void {
    if (this.unsaved() > 0) e.preventDefault();
  }

  private exampleText(values: number[]): string {
    if (values.length === 0) return '';
    return this.i18n.t('pof.form.examples', { list: values.slice(0, 5).join(', ') + (values.length > 5 ? '…' : '') });
  }

  private issuesOf(e: PoEntry): Issue[] {
    const doc = untracked(this.loaded);
    if (!doc) return [];
    let out = this.checked.get(e);
    if (!out) this.checked.set(e, (out = checkEntry(e, doc.file)));
    return out;
  }

  private change(id: number, update: (edit: Edit) => Edit): void {
    const doc = this.loaded();
    const original = doc?.file.entries[id];
    if (!doc || !original || original.obsolete) return;
    const edits = new Map(this.edits());
    const before = edits.get(id) ?? {
      msgstr: Array.from({ length: formCount(original, doc.file.plural) }, (_, i) => original.msgstr[i] ?? ''),
      fuzzy: isFuzzy(original),
    };
    const next = update(before);
    if (isChanged(original, next)) edits.set(id, next);
    else edits.delete(id);
    this.edits.set(edits);
  }

  private fileName(doc: Loaded): string {
    return safeFileName(doc.name, this.i18n.lang() === 'it' ? 'traduzioni.po' : 'translations.po');
  }

  private mayDiscard(): boolean {
    return this.unsaved() === 0 || window.confirm(this.i18n.t('pof.discard'));
  }

  private show(file: PoFile, name: string): void {
    if (file.entries.length === 0 && file.header.size === 0) return this.fail('pof.err.none');
    this.error.set('');
    this.reset({ file, name });
  }

  private fail(key: string): void {
    this.reset(null);
    this.error.set(this.i18n.t(key));
  }

  private reset(doc: Loaded | null): void {
    this.edits.set(new Map());
    this.saved.set(new Map());
    this.page.set(0);
    this.loaded.set(doc);
  }
}
