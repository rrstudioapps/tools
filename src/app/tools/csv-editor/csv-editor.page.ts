// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText, parseCsv, unparseCsv, type Delimiter } from '../csv-json-converter/convert-io';
import {
  MAX_ROWS, PAGE_SIZE, addRow, commit, dedupe, deleteColumn, deleteRow, exportRows, filterRows, findReplace, moveColumn, redo,
  renameColumn, setCell, setHeader, sortRows, startHistory, toSheet, toggleHidden, trimCells, undo, visibleColumns, type History, type Sheet,
} from './csv-editor';
import { CVE_DICTIONARIES } from './csv-editor.i18n';
import { DELIMITERS, SHARE_SCHEMA } from './csv-editor.share';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const DELIMITER_KEYS: Record<Delimiter, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' };

interface Message {
  key: string;
  params?: Record<string, string | number>;
}

@Component({
  selector: 'app-csv-editor',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csv-editor.page.html',
  styleUrl: './csv-editor.page.scss',
})
export class CsvEditorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly header = signal(true);
  protected readonly delimiter = signal<Delimiter>(',');
  protected readonly bom = signal(false);
  protected readonly neutralize = signal(true);
  protected readonly onlyFiltered = signal(false);

  protected readonly history = signal<History | null>(null);
  protected readonly filters = signal<Record<number, string>>({});
  protected readonly page = signal(0);
  protected readonly find = signal('');
  protected readonly replacement = signal('');
  protected readonly findColumn = signal('');
  protected readonly matchCase = signal(false);
  protected readonly wholeCell = signal(false);
  /** Colonne escluse dal confronto dei doppioni (di base si confrontano tutte le visibili). */
  protected readonly dedupeSkip = signal<ReadonlySet<number>>(new Set());

  protected readonly error = signal<Message | null>(null);
  protected readonly status = signal<Message | null>(null);
  private fileName = '';
  private loadId = 0;

  protected readonly delimiters = DELIMITERS;
  protected readonly sheet = computed<Sheet | null>(() => this.history()?.present ?? null);
  protected readonly columns = computed(() => this.sheet()?.columns ?? []);
  protected readonly shown = computed(() => {
    const s = this.sheet();
    return s ? visibleColumns(s) : [];
  });
  protected readonly matching = computed(() => {
    const s = this.sheet();
    return s ? filterRows(s, this.filters()) : [];
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.matching().length / PAGE_SIZE)));
  /** Pagina corrente, riportata nei limiti quando filtri o eliminazioni accorciano l'elenco. */
  protected readonly currentPage = computed(() => Math.min(this.page(), this.pages() - 1));
  protected readonly pageRows = computed(() => {
    const s = this.sheet();
    if (!s) return [];
    const start = this.currentPage() * PAGE_SIZE;
    return this.matching()
      .slice(start, start + PAGE_SIZE)
      .map((index) => ({ index, cells: s.rows[index] }));
  });
  protected readonly counts = computed(() => {
    const nf = new Intl.NumberFormat(this.i18n.lang() === 'it' ? 'it-IT' : 'en-US');
    return {
      rows: nf.format(this.sheet()?.rows.length ?? 0),
      shown: nf.format(this.matching().length),
      columns: nf.format(this.shown().length),
    };
  });
  protected readonly canUndo = computed(() => (this.history()?.past.length ?? 0) > 0);
  protected readonly canRedo = computed(() => (this.history()?.future.length ?? 0) > 0);

  protected readonly headerOn = computed(() => this.sheet()?.header ?? this.header());

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    header: this.headerOn(),
    delimiter: this.delimiter(),
    bom: this.bom(),
    neutralize: this.neutralize(),
  });

  constructor() {
    this.i18n.register(CVE_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['header'] === 'boolean') this.header.set(data['header']);
    if (typeof data['bom'] === 'boolean') this.bom.set(data['bom']);
    if (typeof data['neutralize'] === 'boolean') this.neutralize.set(data['neutralize']);
    const d = DELIMITERS.find((x) => x === data['delimiter']);
    if (d) this.delimiter.set(d);
  }

  protected delimiterLabel(d: Delimiter): string {
    return this.i18n.t('cve.delim.' + DELIMITER_KEYS[d]);
  }

  protected async loadFile(file: File): Promise<void> {
    if (file.size > MAX_FILE_BYTES) {
      this.error.set({ key: 'cve.err.fileTooBig' });
      return;
    }
    const id = ++this.loadId;
    try {
      const text = decodeText(await file.arrayBuffer());
      if (id !== this.loadId) return;
      await this.open(text, file.name, id);
    } catch {
      this.error.set({ key: 'cve.err.read' });
    }
  }

  protected openPasted(): void {
    void this.open(this.input(), '', ++this.loadId);
  }

  private async open(text: string, name: string, id: number): Promise<void> {
    if (text.length > MAX_FILE_BYTES) {
      this.error.set({ key: 'cve.err.fileTooBig' });
      return;
    }
    try {
      const parsed = await parseCsv(text, 'auto');
      if (id !== this.loadId) return;
      const sheet = toSheet(parsed.rows, this.header());
      if ('error' in sheet) {
        this.error.set({ key: 'cve.err.' + sheet.error });
        return;
      }
      this.fileName = name;
      this.history.set(startHistory(sheet));
      this.delimiter.set(parsed.delimiter);
      this.filters.set({});
      this.dedupeSkip.set(new Set());
      this.findColumn.set('');
      this.page.set(0);
      this.error.set(null);
      this.status.set({ key: 'cve.status.loaded', params: { rows: sheet.rows.length, columns: sheet.columns.length } });
    } catch {
      this.error.set({ key: 'cve.err.read' });
    }
  }

  protected changeHeader(on: boolean): void {
    this.header.set(on);
    this.filters.set({});
    this.apply((s) => setHeader(s, on));
  }

  private apply(change: (s: Sheet) => Sheet, status: Message | null = null): void {
    const h = this.history();
    if (!h) return;
    this.history.set(commit(h, change(h.present)));
    this.status.set(status);
  }

  protected rename(key: number, name: string): void {
    this.apply((s) => renameColumn(s, key, name));
  }
  protected move(key: number, delta: -1 | 1): void {
    this.apply((s) => moveColumn(s, key, delta));
  }
  protected toggle(key: number): void {
    this.clearFilter(key);
    this.apply((s) => toggleHidden(s, key));
  }
  protected removeColumn(key: number): void {
    this.clearFilter(key);
    if (this.findColumn() === String(key)) this.findColumn.set('');
    this.apply((s) => deleteColumn(s, key));
  }

  /** Il filtro di una colonna che sparisce dalla griglia non deve restare attivo senza che si veda. */
  private clearFilter(key: number): void {
    this.filters.update((f) => ({ ...f, [key]: '' }));
  }

  protected setFilter(key: number, value: string): void {
    this.filters.update((f) => ({ ...f, [key]: value }));
    this.page.set(0);
  }
  protected clearFilters(): void {
    this.filters.set({});
    this.page.set(0);
  }
  protected edit(row: number, key: number, value: string): void {
    this.apply((s) => setCell(s, row, key, value));
  }
  protected sort(key: number, direction: 'asc' | 'desc'): void {
    this.apply((s) => sortRows(s, key, direction), { key: 'cve.status.sorted' });
    this.page.set(0);
  }
  protected newRow(): void {
    if ((this.sheet()?.rows.length ?? 0) >= MAX_ROWS) {
      this.error.set({ key: 'cve.err.tooManyRows' });
      return;
    }
    this.filters.set({});
    this.apply(addRow, { key: 'cve.status.added' });
    this.page.set(this.pages() - 1);
  }
  protected removeRow(index: number): void {
    this.apply((s) => deleteRow(s, index));
  }

  protected toggleDedupeColumn(key: number): void {
    this.dedupeSkip.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected removeDuplicates(): void {
    const s = this.sheet();
    if (!s) return;
    const keys = visibleColumns(s)
      .map((c) => c.key)
      .filter((k) => !this.dedupeSkip().has(k));
    const result = dedupe(s, keys);
    this.apply(() => (result.removed ? result.sheet : s), { key: 'cve.status.deduped', params: { n: result.removed } });
  }

  protected replaceAll(): void {
    const s = this.sheet();
    if (!s || !this.find()) return;
    const result = findReplace(s, {
      find: this.find(),
      replace: this.replacement(),
      key: this.findColumn() === '' ? null : Number(this.findColumn()),
      matchCase: this.matchCase(),
      wholeCell: this.wholeCell(),
    });
    this.apply(() => result.sheet, { key: 'cve.status.replaced', params: { n: result.changed } });
  }

  protected trim(): void {
    const s = this.sheet();
    if (!s) return;
    const result = trimCells(s);
    this.apply(() => result.sheet, { key: 'cve.status.trimmed', params: { n: result.changed } });
  }

  protected undoStep(): void {
    this.history.update((h) => h && undo(h));
    this.status.set({ key: 'cve.status.undone' });
  }
  protected redoStep(): void {
    this.history.update((h) => h && redo(h));
    this.status.set({ key: 'cve.status.redone' });
  }

  protected async download(): Promise<void> {
    const s = this.sheet();
    if (!s || this.shown().length === 0) return;
    const rows = exportRows(s, {
      neutralize: this.neutralize(),
      indexes: this.onlyFiltered() ? this.matching() : undefined,
    });
    const text = (this.bom() ? '\uFEFF' : '') + (await unparseCsv(rows, this.delimiter(), false));
    const fallback = this.i18n.t('cve.fileName');
    const base = safeFileName(this.fileName.replace(/\.[^.]*$/, ''), fallback);
    const name = this.fileName ? `${base}-${fallback}.csv` : `${fallback}.csv`;
    saveBytes(new TextEncoder().encode(text), name, 'text/csv;charset=utf-8');
  }

  protected clear(): void {
    this.loadId++;
    this.input.set('');
    this.history.set(null);
    this.filters.set({});
    this.find.set('');
    this.replacement.set('');
    this.error.set(null);
    this.status.set(null);
  }
}
