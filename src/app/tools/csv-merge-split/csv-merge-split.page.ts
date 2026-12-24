// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText, parseCsv, unparseCsv, type Delimiter } from '../csv-json-converter/convert-io';
import { createZip } from '../zip-tool/zip-tool';
import {
  CmsError, MAX_FILES, joinTables, mergeTables, outputRows, partNames, splitByCount, splitByValue, toTable,
  type JoinType, type Part, type Table,
} from './csv-merge-split';
import { CMS_DICTIONARIES } from './csv-merge-split.i18n';
import { DELIMITERS, JOIN_TYPES, MODES, SHARE_SCHEMA, SPLIT_BY } from './csv-merge-split.share';

type Mode = (typeof MODES)[number];
type SplitBy = (typeof SPLIT_BY)[number];

const MAX_TOTAL_BYTES = 30 * 1024 * 1024;
const PREVIEW_ROWS = 20;
const PREVIEW_COLUMNS = 30;
const DELIMITER_KEYS: Record<Delimiter, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' };

/** Testo letto da un file: si rilegge come tabella quando cambia l'opzione sull'intestazione. */
interface Loaded {
  id: number;
  name: string;
  size: number;
  matrix: string[][];
}

interface Outcome {
  header: string[];
  rows: string[][];
  parts: Part[] | null;
  note: { key: string; params: Record<string, string | number> } | null;
}

@Component({
  selector: 'app-csv-merge-split',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csv-merge-split.page.html',
  styleUrl: './csv-merge-split.page.scss',
})
export class CsvMergeSplitPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('merge');
  protected readonly files = signal<Loaded[]>([]);
  protected readonly header = signal(true);
  protected readonly source = signal(false);
  protected readonly splitBy = signal<SplitBy>('count');
  protected readonly perFile = signal('1000');
  protected readonly splitColumn = signal(0);
  protected readonly leftKey = signal(0);
  protected readonly rightKey = signal(0);
  protected readonly joinType = signal<JoinType>('inner');
  protected readonly loose = signal(false);
  protected readonly delimiter = signal<Delimiter>(',');
  protected readonly bom = signal(false);
  protected readonly neutralize = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  private nextId = 0;
  private generation = 0;

  protected readonly delimiters = DELIMITERS;
  protected readonly joinTypes = JOIN_TYPES;
  protected readonly splitModes = SPLIT_BY;
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((value) => ({ value, label: this.i18n.t('cms.mode.' + value) })));

  private readonly tables = computed<{ tables: Table[]; error: string | null }>(() => {
    try {
      return { tables: this.files().map((f) => toTable(f.name, f.matrix, this.header())), error: null };
    } catch (e) {
      return { tables: [], error: e instanceof CmsError ? e.code : 'read' };
    }
  });
  protected readonly splitColumns = computed(() => this.tables().tables[0]?.header ?? []);
  protected readonly leftColumns = computed(() => this.tables().tables[0]?.header ?? []);
  protected readonly rightColumns = computed(() => this.tables().tables[1]?.header ?? []);
  /** Vero se ci sono abbastanza file per la modalità scelta. */
  protected readonly ready = computed(() => this.files().length >= (this.mode() === 'split' ? 1 : 2));

  private readonly computedOutcome = computed<{ outcome: Outcome | null; error: string | null }>(() => {
    const { tables, error } = this.tables();
    if (error) return { outcome: null, error };
    if (!this.ready() || tables.length === 0) return { outcome: null, error: null };
    try {
      return { outcome: this.build(tables), error: null };
    } catch (e) {
      return { outcome: null, error: e instanceof CmsError ? e.code : 'read' };
    }
  });
  protected readonly outcome = computed(() => this.computedOutcome().outcome);
  protected readonly errorText = computed(() => {
    const code = this.loadError() ?? this.computedOutcome().error;
    return code ? this.i18n.t('cms.err.' + code) : '';
  });
  /** L'errore riguarda il campo «righe per file». */
  protected readonly perFileError = computed(() => ['badCount', 'tooManyParts'].includes(this.computedOutcome().error ?? ''));
  protected readonly preview = computed(() => {
    const o = this.outcome();
    if (!o) return null;
    return {
      header: o.header.slice(0, PREVIEW_COLUMNS),
      rows: o.rows.slice(0, PREVIEW_ROWS).map((r) => r.slice(0, PREVIEW_COLUMNS)),
    };
  });
  protected readonly summary = computed(() => {
    const o = this.outcome();
    if (!o) return '';
    const nf = new Intl.NumberFormat(this.i18n.lang() === 'it' ? 'it-IT' : 'en-US');
    const base = this.i18n.t('cms.summary', { rows: nf.format(o.rows.length), columns: nf.format(o.header.length) });
    const parts = o.parts ? ' ' + this.i18n.t('cms.summaryParts', { n: nf.format(o.parts.length) }) : '';
    const note = o.note ? ' ' + this.i18n.t(o.note.key, o.note.params) : '';
    return base + parts + note;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const perFile = Number(this.perFile());
    return {
      mode: this.mode(),
      header: this.header(),
      source: this.source(),
      splitBy: this.splitBy(),
      ...(Number.isInteger(perFile) && perFile >= 1 && perFile <= 300000 ? { perFile } : {}),
      join: this.joinType(),
      loose: this.loose(),
      delimiter: this.delimiter(),
      bom: this.bom(),
      neutralize: this.neutralize(),
    };
  };

  constructor() {
    this.i18n.register(CMS_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const mode = MODES.find((x) => x === data['mode']);
    if (mode) this.mode.set(mode);
    const by = SPLIT_BY.find((x) => x === data['splitBy']);
    if (by) this.splitBy.set(by);
    const join = JOIN_TYPES.find((x) => x === data['join']);
    if (join) this.joinType.set(join);
    const delimiter = DELIMITERS.find((x) => x === data['delimiter']);
    if (delimiter) this.delimiter.set(delimiter);
    if (typeof data['perFile'] === 'number') this.perFile.set(String(data['perFile']));
    if (typeof data['header'] === 'boolean') this.header.set(data['header']);
    if (typeof data['source'] === 'boolean') this.source.set(data['source']);
    if (typeof data['loose'] === 'boolean') this.loose.set(data['loose']);
    if (typeof data['bom'] === 'boolean') this.bom.set(data['bom']);
    if (typeof data['neutralize'] === 'boolean') this.neutralize.set(data['neutralize']);
  }

  protected delimiterLabel(d: Delimiter): string {
    return this.i18n.t('cms.delim.' + DELIMITER_KEYS[d]);
  }

  protected async addFiles(list: File[]): Promise<void> {
    const total = [...this.files(), ...list].reduce((n, f) => n + f.size, 0);
    if (this.files().length + list.length > MAX_FILES) {
      this.loadError.set('tooManyFiles');
      return;
    }
    if (total > MAX_TOTAL_BYTES) {
      this.loadError.set('tooBig');
      return;
    }
    const generation = this.generation;
    this.busy.set(true);
    this.loadError.set(null);
    try {
      for (const file of list) {
        const parsed = await parseCsv(decodeText(await file.arrayBuffer()), 'auto');
        if (generation !== this.generation) return;
        if (parsed.rows.length === 0) {
          this.loadError.set('empty');
          continue;
        }
        if (this.files().length === 0) this.delimiter.set(parsed.delimiter);
        this.files.update((all) => [...all, { id: this.nextId++, name: file.name, size: file.size, matrix: parsed.rows }]);
      }
    } catch {
      this.loadError.set('read');
    } finally {
      this.busy.set(false);
    }
  }

  protected remove(id: number): void {
    this.files.update((all) => all.filter((f) => f.id !== id));
    this.resetColumns();
  }

  /** L'ordine dei file decide l'ordine delle righe unite e quale file sta a sinistra nel join. */
  protected moveUp(index: number): void {
    this.files.update((all) => {
      const next = all.slice();
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
    this.resetColumns();
  }

  private resetColumns(): void {
    this.splitColumn.set(0);
    this.leftKey.set(0);
    this.rightKey.set(0);
    this.loadError.set(null);
  }

  private build(tables: Table[]): Outcome {
    const first = tables[0];
    if (this.mode() === 'merge') {
      const r = mergeTables(tables, this.source() ? this.i18n.t('cms.sourceColumn') : null);
      return { header: r.header, rows: r.rows, parts: null, note: r.mismatch ? { key: 'cms.mismatch', params: {} } : null };
    }
    if (this.mode() === 'split') {
      const parts =
        this.splitBy() === 'count'
          ? splitByCount(first.rows, Number(this.perFile().trim() || NaN))
          : splitByValue(first.rows, Math.min(this.splitColumn(), first.header.length - 1));
      return { header: first.header, rows: first.rows, parts, note: null };
    }
    const second = tables[1];
    const r = joinTables(first, second, {
      leftKey: Math.min(this.leftKey(), first.header.length - 1),
      rightKey: Math.min(this.rightKey(), second.header.length - 1),
      type: this.joinType(),
      loose: this.loose(),
    });
    return { header: r.header, rows: r.rows, parts: null, note: { key: 'cms.unmatched', params: { n: r.unmatched } } };
  }

  private async csvBytes(header: string[], rows: string[][]): Promise<Uint8Array> {
    const all = outputRows(header, rows, { header: this.header(), neutralize: this.neutralize() });
    const text = (this.bom() ? '\uFEFF' : '') + (await unparseCsv(all, this.delimiter(), false));
    return new TextEncoder().encode(text);
  }

  protected async download(): Promise<void> {
    const o = this.outcome();
    if (!o || this.busy()) return;
    this.busy.set(true);
    try {
      const stem = safeFileName(this.files()[0].name.replace(/\.[^.]*$/, ''), 'csv');
      if (o.parts) {
        const names = partNames(o.parts.map((p) => p.label), stem, this.i18n.t('cms.emptyValue'));
        const inputs: { path: string; data: Uint8Array }[] = [];
        for (const [i, part] of o.parts.entries()) inputs.push({ path: names[i], data: await this.csvBytes(o.header, part.rows) });
        saveBytes(await createZip(inputs, 6), `${stem}-${this.i18n.t('cms.zipName')}.zip`, 'application/zip');
      } else {
        const suffix = this.i18n.t(this.mode() === 'merge' ? 'cms.mergedName' : 'cms.joinedName');
        saveBytes(await this.csvBytes(o.header, o.rows), `${stem}-${suffix}.csv`, 'text/csv;charset=utf-8');
      }
    } catch {
      this.loadError.set('write');
    } finally {
      this.busy.set(false);
    }
  }

  protected clear(): void {
    this.generation++;
    this.files.set([]);
    this.busy.set(false);
    this.resetColumns();
  }
}
