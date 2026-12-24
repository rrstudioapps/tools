// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { CIT_DICTIONARIES } from './citation-generator.i18n';
import { MAX_SHARED_BIB, SHARE_SCHEMA } from './citation-generator.share';
import {
  MAX_ENTRIES, SOURCE_TYPES, STYLE_IDS, emptySource, format, importText, namesToText, parseNames, plain, sortSources, toBibtex, toHtml, toRis,
  type CiteLang, type Source, type SourceType, type StyleId,
} from './citation-generator';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

type TextKey = 'title' | 'container' | 'publisher' | 'place' | 'year' | 'month' | 'day' | 'volume' | 'issue' | 'pages' | 'edition' | 'doi' | 'url' | 'accessed' | 'isbn';

/** Campi di testo mostrati per ogni tipo di fonte, nell'ordine di compilazione (dopo autori e titolo). */
const FIELDS: Record<SourceType, readonly TextKey[]> = {
  book: ['year', 'publisher', 'place', 'edition', 'volume', 'isbn', 'doi', 'url', 'accessed'],
  article: ['container', 'year', 'month', 'volume', 'issue', 'pages', 'doi', 'url', 'accessed'],
  website: ['container', 'year', 'month', 'day', 'url', 'accessed'],
  chapter: ['container', 'year', 'publisher', 'place', 'edition', 'volume', 'pages', 'isbn', 'doi', 'url', 'accessed'],
  thesis: ['year', 'publisher', 'container', 'doi', 'url', 'accessed'],
};

interface Form {
  authors: string;
  editors: string;
  thesisType: Source['thesisType'];
  text: Record<TextKey, string>;
}

const emptyForm = (): Form => ({
  authors: '',
  editors: '',
  thesisType: 'phd',
  text: { title: '', container: '', publisher: '', place: '', year: '', month: '', day: '', volume: '', issue: '', pages: '', edition: '', doi: '', url: '', accessed: '', isbn: '' },
});

@Component({
  selector: 'app-citation-generator',
  imports: [CopyButton, FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './citation-generator.page.html',
  styleUrl: './citation-generator.page.scss',
})
export class CitationGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly types = SOURCE_TYPES;
  protected readonly styles = STYLE_IDS;
  protected readonly max = MAX_ENTRIES;
  protected readonly style = signal<StyleId>('apa');
  protected readonly type = signal<SourceType>('book');
  protected readonly form = signal<Form>(emptyForm());
  protected readonly entries = signal<{ id: number; source: Source }[]>([]);
  protected readonly editing = signal<number | null>(null);
  protected readonly errorKey = signal('');
  protected readonly importInput = signal('');
  protected readonly importResult = signal<{ key: string; n: number; error: boolean } | null>(null);
  protected readonly richState = signal<'' | 'cit.copied' | 'cit.copyFailed'>('');
  private nextId = 1;
  private richTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly lang = computed<CiteLang>(() => (this.i18n.lang() === 'en' ? 'en' : 'it'));
  protected readonly fields = computed(() => FIELDS[this.type()]);
  protected readonly hasEditors = computed(() => this.type() === 'book' || this.type() === 'chapter');
  protected readonly source = computed<Source>(() => {
    const f = this.form();
    const type = this.type();
    const s = emptySource(type);
    // solo i campi del tipo scelto: quelli nascosti non entrano nella citazione
    for (const k of ['title', ...FIELDS[type]] as const) s[k] = f.text[k];
    s.authors = parseNames(f.authors);
    s.editors = this.hasEditors() ? parseNames(f.editors) : [];
    s.thesisType = f.thesisType;
    return s;
  });
  protected readonly hasContent = computed(() => this.source().title.trim() !== '' || this.source().authors.length > 0);
  protected readonly preview = computed(() => (this.hasContent() ? format(this.source(), this.style(), this.lang()) : []));
  protected readonly previewText = computed(() => plain(this.preview()));

  private readonly sorted = computed(() => {
    const list = this.entries();
    return sortSources(list.map((e) => e.source)).map((source) => list.find((e) => e.source === source)!);
  });
  protected readonly rows = computed(() => this.sorted().map((e) => ({ id: e.id, title: e.source.title, runs: format(e.source, this.style(), this.lang()) })));
  protected readonly bibText = computed(() => this.rows().map((r) => plain(r.runs)).join('\n\n'));
  private readonly sharedBib = computed(() => toBibtex(this.entries().map((e) => e.source)));
  protected readonly tooLongToShare = computed(() => this.sharedBib().length > MAX_SHARED_BIB);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ style: this.style(), type: this.type(), bib: this.tooLongToShare() ? '' : this.sharedBib() });

  constructor() {
    this.i18n.register(CIT_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => clearTimeout(this.richTimer));
  }

  protected months(): { value: string; label: string }[] {
    const fmt = new Intl.DateTimeFormat(this.lang(), { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: fmt.format(Date.UTC(2000, i, 1)) }));
  }

  protected labelKey(k: TextKey): string {
    if (k === 'container') return `cit.f.container.${this.type()}`;
    if (k === 'publisher' && this.type() === 'thesis') return 'cit.f.publisher.thesis';
    return `cit.f.${k}`;
  }

  protected restoreShared(data: ShareData): void {
    const { style, type, bib } = data;
    if (STYLE_IDS.includes(style as StyleId)) this.style.set(style as StyleId);
    if (SOURCE_TYPES.includes(type as SourceType)) this.type.set(type as SourceType);
    if (typeof bib === 'string' && bib) {
      this.entries.set([]);
      this.addAll(importText(bib).sources);
    }
  }

  protected setText(k: TextKey, value: string): void {
    this.errorKey.set('');
    this.form.update((f) => ({ ...f, text: { ...f.text, [k]: value } }));
  }

  protected setForm(k: 'authors' | 'editors', value: string): void {
    this.form.update((f) => ({ ...f, [k]: value }));
  }

  protected setThesisType(value: string): void {
    this.form.update((f) => ({ ...f, thesisType: value === 'master' ? 'master' : 'phd' }));
  }

  protected today(): void {
    if (!this.browser) return;
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, '0');
    this.setText('accessed', `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
  }

  protected submit(): void {
    const source = this.source();
    if (!source.title.trim()) return this.errorKey.set('cit.err.title');
    const id = this.editing();
    if (id !== null) this.entries.update((list) => list.map((e) => (e.id === id ? { id, source } : e)));
    else if (this.entries().length >= MAX_ENTRIES) return this.errorKey.set('cit.err.full');
    else this.addAll([source]);
    this.clearForm();
  }

  protected clearForm(): void {
    this.form.set(emptyForm());
    this.editing.set(null);
    this.errorKey.set('');
  }

  protected edit(id: number): void {
    const s = this.entries().find((e) => e.id === id)?.source;
    if (!s) return;
    const form = emptyForm();
    for (const k of Object.keys(form.text) as TextKey[]) form.text[k] = s[k];
    this.type.set(s.type);
    this.form.set({ ...form, authors: namesToText(s.authors), editors: namesToText(s.editors), thesisType: s.thesisType });
    this.editing.set(id);
    this.errorKey.set('');
    if (this.browser) document.getElementById('cit-authors')?.focus();
  }

  protected remove(id: number): void {
    this.entries.update((list) => list.filter((e) => e.id !== id));
    if (this.editing() === id) this.clearForm();
  }

  protected clearBib(): void {
    this.entries.set([]);
    this.editing.set(null);
    this.importResult.set(null);
  }

  /** Aggiunge fino al limite; restituisce quante voci sono entrate. */
  private addAll(sources: Source[]): number {
    const add = sources.slice(0, MAX_ENTRIES - this.entries().length).map((source) => ({ id: this.nextId++, source }));
    this.entries.update((list) => [...list, ...add]);
    return add.length;
  }

  protected runImport(): void {
    const { sources, truncated } = importText(this.importInput());
    const n = this.addAll(sources);
    const cut = truncated || n < sources.length;
    const key = cut ? 'cit.import.truncated' : n ? 'cit.import.done' : 'cit.import.none';
    this.importResult.set({ key, n, error: !n });
    if (n) this.importInput.set('');
  }

  protected async onFile(file: File): Promise<void> {
    if (file.size > MAX_FILE_BYTES) return this.importResult.set({ key: 'cit.import.tooBig', n: 0, error: true });
    this.importInput.set(await file.text());
    this.runImport();
  }

  protected async copyRich(): Promise<void> {
    if (!this.browser) return;
    try {
      const html = toHtml(this.rows().map((r) => r.runs));
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([this.bibText()], { type: 'text/plain' }) }),
      ]);
      this.richState.set('cit.copied');
    } catch {
      this.richState.set('cit.copyFailed');
    }
    clearTimeout(this.richTimer);
    this.richTimer = setTimeout(() => this.richState.set(''), 2000);
  }

  protected download(kind: 'txt' | 'bib' | 'ris'): void {
    if (!this.browser || !this.entries().length) return;
    const sources = this.sorted().map((e) => e.source);
    const text = kind === 'txt' ? this.bibText() + '\n' : kind === 'bib' ? toBibtex(sources) : toRis(sources);
    const mime = { txt: 'text/plain', bib: 'application/x-bibtex', ris: 'application/x-research-info-systems' }[kind];
    saveBytes(new TextEncoder().encode(text), `${this.i18n.t('cit.file')}.${kind}`, `${mime};charset=utf-8`);
  }
}
