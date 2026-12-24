// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { neutralizeFormula } from '../csv-json-converter/convert';
import { parseCsv, unparseCsv, type Delimiter } from '../csv-json-converter/convert-io';
import {
  FixedError, MAX_BYTES, MAX_COLUMNS, decodeBytes, encodeText, layoutFromJson, layoutToJson, layoutWidth, mapRecords,
  parseFixed, proposeColumns, ruler, splitLines, validateLayout, writeFixed, type Column, type Encoding,
} from './fixed-width-converter';
import { FXW_DICTIONARIES } from './fixed-width-converter.i18n';
import { SHARE_SCHEMA } from './fixed-width-converter.share';

type Mode = 'toCsv' | 'toFixed';
const PREVIEW = 30;

const EXAMPLE_FIXED = 'codice descrizione        qta  prezzo\nA001   Vite 4x30          120    0.05\nB017   Staffa angolare      8    1.20\nC230   Tassello nylon      45    0.10\n';
const EXAMPLE_CSV = 'codice;descrizione;qta;prezzo\nA001;Vite 4x30;120;0.05\nB017;Staffa angolare;8;1.20\nC230;Tassello nylon;45;0.10\n';
const EXAMPLE_LAYOUT: Column[] = [
  { name: 'codice', start: 1, length: 7, align: 'left', pad: ' ' },
  { name: 'descrizione', start: 8, length: 19, align: 'left', pad: ' ' },
  { name: 'qta', start: 27, length: 3, align: 'right', pad: ' ' },
  { name: 'prezzo', start: 30, length: 8, align: 'right', pad: ' ' },
];

@Component({
  selector: 'app-fixed-width-converter',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fixed-width-converter.page.html',
  styleUrl: './fixed-width-converter.page.scss',
})
export class FixedWidthConverterPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('toCsv');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'toCsv', label: this.i18n.t('fxw.mode.toCsv') },
    { value: 'toFixed', label: this.i18n.t('fxw.mode.toFixed') },
  ]);
  protected readonly text = signal('');
  private readonly bytes = signal<Uint8Array | null>(null);
  private readonly fileName = signal('');
  protected readonly encoding = signal<Encoding | 'auto'>('auto');
  protected readonly usedEncoding = signal('');
  protected readonly header = signal(true);
  protected readonly trim = signal(true);
  protected readonly delimiter = signal<Delimiter | 'auto'>('auto');
  protected readonly neutralize = signal(false);
  protected readonly truncate = signal(false);
  protected readonly outEncoding = signal<Encoding>('utf-8');
  protected readonly crlf = signal(true);
  protected readonly columns = signal<Column[]>([]);
  protected readonly loadError = signal('');
  protected readonly maxColumns = MAX_COLUMNS;

  private readonly csv = signal<{ rows: string[][]; delimiter: Delimiter; failed: boolean }>({ rows: [], delimiter: ';', failed: false });
  private readonly csvOut = signal('');
  private csvRun = 0;
  private outRun = 0;

  protected readonly delimiters: readonly { value: Delimiter; key: string }[] = [
    { value: ',', key: 'fxw.delimiter.comma' },
    { value: ';', key: 'fxw.delimiter.semicolon' },
    { value: '\t', key: 'fxw.delimiter.tab' },
    { value: '|', key: 'fxw.delimiter.pipe' },
  ];

  protected readonly layoutErrors = computed(() => validateLayout(this.columns()));
  protected readonly width = computed(() => (this.layoutErrors().length ? 0 : layoutWidth(this.columns())));

  private readonly lines = computed(() => {
    try {
      return { lines: splitLines(this.text()), error: '' };
    } catch (e) {
      return { lines: [] as string[], error: this.errorText(e) };
    }
  });

  protected readonly rulerText = computed(() => {
    if (this.mode() !== 'toCsv') return '';
    const sample = this.lines().lines.slice(0, 5).map((l) => l.slice(0, 400));
    const cols = this.columns();
    const width = Math.max(this.width(), ...sample.map((l) => l.length), 0);
    return width === 0 ? '' : [...ruler(width, cols), ...sample].join('\n');
  });

  private readonly parsed = computed(() => {
    if (this.mode() !== 'toCsv' || this.layoutErrors().length || !this.text()) return null;
    const { lines, error } = this.lines();
    if (error) return null;
    return parseFixed(this.header() ? lines.slice(1) : lines, this.columns(), this.trim());
  });

  private readonly written = computed(() => {
    if (this.mode() !== 'toFixed' || this.layoutErrors().length || !this.text()) return null;
    const { rows, failed } = this.csv();
    if (failed || rows.length === 0) return null;
    const mapped = mapRecords(rows, this.columns(), this.header());
    try {
      return { ...writeFixed(mapped.records, this.columns()), missing: mapped.missing, ignored: mapped.ignored, error: '' };
    } catch (e) {
      return { lines: [], overflows: [], overflowCount: 0, cleaned: 0, missing: [], ignored: 0, error: this.errorText(e) };
    }
  });

  protected readonly blocked = computed(() => (this.written()?.overflowCount ?? 0) > 0 && !this.truncate());

  protected readonly output = computed(() => {
    if (this.mode() === 'toCsv') return this.parsed() ? this.csvOut() : '';
    const w = this.written();
    if (!w || this.blocked() || w.lines.length === 0) return '';
    const eol = this.crlf() ? '\r\n' : '\n';
    return w.lines.join(eol) + eol;
  });

  protected readonly preview = computed(() => this.output().split(/\r?\n/).slice(0, PREVIEW).join('\n').replace(/\n+$/, ''));
  protected readonly previewCount = PREVIEW;

  protected readonly unmappable = computed(() =>
    this.mode() === 'toFixed' && this.outEncoding() === 'windows-1252' ? encodeText(this.output(), 'windows-1252').unmappable.slice(0, 20).join(' ') : '',
  );

  protected readonly error = computed(() => {
    if (this.loadError()) return this.loadError();
    if (this.lines().error) return this.lines().error;
    if (this.mode() === 'toFixed' && this.csv().failed) return this.i18n.t('fxw.err.csv');
    return this.written()?.error ?? '';
  });

  protected readonly report = computed(() => {
    const p = this.parsed();
    const w = this.written();
    const t = (k: string, params: Record<string, string | number>): string => this.i18n.t(k, params);
    const summary: string[] = [];
    let details: string[] = [];
    if (p) {
      summary.push(t('fxw.rows', { n: p.rows.length }));
      for (const kind of ['short', 'long', 'gap'] as const) if (p.totals[kind]) summary.push(t('fxw.issue.' + kind, { n: p.totals[kind] }));
      details = p.issues.map((i) => t('fxw.issue.line.' + i.kind, { line: i.line + (this.header() ? 1 : 0), length: i.length }));
    } else if (w && !w.error) {
      summary.push(t('fxw.rows', { n: w.lines.length }));
      if (w.missing.length) summary.push(t('fxw.missing', { list: w.missing.join(', ') }));
      if (w.ignored) summary.push(t('fxw.ignored', { n: w.ignored }));
      if (w.cleaned) summary.push(t('fxw.cleaned', { n: w.cleaned }));
      if (w.overflowCount) summary.push(t('fxw.overflow', { n: w.overflowCount }));
      details = w.overflows.map((o) => t('fxw.overflow.line', { row: o.row, length: o.length, column: o.column, value: o.value }));
    }
    return { summary, details };
  });

  protected readonly overflowCount = computed(() => this.written()?.overflowCount ?? 0);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const layout = this.layoutErrors().length ? '' : JSON.stringify(JSON.parse(layoutToJson(this.columns())));
    return {
      mode: this.mode(),
      delimiter: this.delimiter(),
      header: this.header(),
      trim: this.trim(),
      layout: layout.length <= 6000 ? layout : '',
    };
  };

  constructor() {
    this.i18n.register(FXW_DICTIONARIES);
    // il CSV si legge in modo asincrono (PapaParse è caricato solo quando serve)
    effect(() => {
      const text = this.text();
      const delimiter = this.delimiter();
      const run = ++this.csvRun;
      if (this.mode() !== 'toFixed' || !text) return;
      void parseCsv(text, delimiter).then(
        (r) => {
          if (run === this.csvRun) this.csv.set({ ...r, failed: false });
        },
        () => {
          if (run === this.csvRun) this.csv.set({ rows: [], delimiter: ';', failed: true });
        },
      );
    });
    effect(() => {
      const p = this.parsed();
      const delimiter = this.delimiter();
      const neutralize = this.neutralize();
      const header = this.header();
      const run = ++this.outRun;
      untracked(() => this.csvOut.set(''));
      if (!p) return;
      let rows = header ? [this.columns().map((c) => c.name), ...p.rows] : p.rows;
      if (neutralize) rows = rows.map((r) => r.map(neutralizeFormula));
      void unparseCsv(rows, delimiter === 'auto' ? ';' : delimiter, false).then((csv) => {
        if (run === this.outRun) this.csvOut.set(csv + '\r\n');
      });
    });
  }

  private errorText(e: unknown): string {
    if (!(e instanceof FixedError)) throw e;
    return this.i18n.t('fxw.err.' + e.code);
  }

  protected setText(value: string): void {
    this.bytes.set(null);
    this.usedEncoding.set('');
    this.loadError.set('');
    this.text.set(value);
  }

  protected async loadFile(file: File): Promise<void> {
    this.loadError.set('');
    if (file.size > MAX_BYTES) {
      this.loadError.set(this.i18n.t('fxw.err.tooBig'));
      return;
    }
    this.bytes.set(new Uint8Array(await file.arrayBuffer()));
    this.fileName.set(file.name);
    this.decode();
  }

  protected setEncoding(value: Encoding | 'auto'): void {
    this.encoding.set(value);
    this.decode();
  }

  private decode(): void {
    const bytes = this.bytes();
    if (!bytes) return;
    const r = decodeBytes(bytes, this.encoding());
    this.usedEncoding.set(r.encoding);
    this.text.set(r.text.replace(/^﻿/, ''));
  }

  protected loadExample(): void {
    this.setText(this.mode() === 'toCsv' ? EXAMPLE_FIXED : EXAMPLE_CSV);
    this.header.set(true);
    this.columns.set(EXAMPLE_LAYOUT.map((c) => ({ ...c })));
  }

  protected clear(): void {
    this.setText('');
    this.fileName.set('');
  }

  protected propose(): void {
    if (this.mode() === 'toCsv') {
      this.columns.set(proposeColumns(this.lines().lines, this.header()));
      return;
    }
    // dal CSV: una colonna per campo, larga quanto il valore più lungo
    const rows = this.csv().rows.slice(0, 5000);
    const count = Math.min(MAX_COLUMNS, rows.reduce((n, r) => Math.max(n, r.length), 0));
    const seen = new Set<string>();
    let start = 1;
    this.columns.set(
      Array.from({ length: count }, (_, i) => {
        let name = this.header() ? (rows[0]?.[i] ?? '').trim().slice(0, 60) : '';
        if (!name || seen.has(name)) name = `col${i + 1}`;
        seen.add(name);
        const body = this.header() ? rows.slice(1) : rows;
        const length = Math.min(200, body.reduce((n, r) => Math.max(n, [...(r[i] ?? '')].length), 1));
        const col: Column = { name, start, length, align: 'left', pad: ' ' };
        start += length;
        return col;
      }),
    );
  }

  protected addColumn(): void {
    const cols = this.columns();
    const end = cols.reduce((w, c) => Math.max(w, (c.start || 0) + (c.length || 0) - 1), 0);
    let n = cols.length + 1;
    while (cols.some((c) => c.name === `col${n}`)) n++;
    this.columns.set([...cols, { name: `col${n}`, start: end + 1, length: 10, align: 'left', pad: ' ' }]);
  }

  protected removeColumn(index: number): void {
    this.columns.update((cols) => cols.filter((_, i) => i !== index));
  }

  protected setColumn(index: number, patch: Partial<Column>): void {
    this.columns.update((cols) => cols.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  protected toNumber(value: string): number {
    return value.trim() === '' ? Number.NaN : Number(value);
  }

  protected invalid(index: number, code: string): boolean {
    return this.layoutErrors().some((e) => e.index === index && e.code === code);
  }

  protected exportLayout(): void {
    const name = this.i18n.lang() === 'it' ? 'tracciato.json' : 'layout.json';
    saveBytes(new TextEncoder().encode(layoutToJson(this.columns())), name, 'application/json');
  }

  protected async importLayout(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.loadError.set('');
    try {
      if (file.size > 200_000) throw new FixedError('layout');
      this.columns.set(layoutFromJson((await file.text()).replace(/^﻿/, '')));
    } catch (e) {
      this.loadError.set(this.errorText(e));
    }
  }

  protected download(): void {
    const out = this.output();
    if (!out) return;
    const csv = this.mode() === 'toCsv';
    const base = this.fileName().replace(/\.[^.]*$/, '') || (this.i18n.lang() === 'it' ? 'dati' : 'data');
    const encoding = this.outEncoding();
    const { bytes } = encodeText(out, encoding);
    saveBytes(bytes, `${base}.${csv ? 'csv' : 'txt'}`, `${csv ? 'text/csv' : 'text/plain'};charset=${encoding}`);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['mode'] === 'toCsv' || s['mode'] === 'toFixed') this.mode.set(s['mode']);
    const d = s['delimiter'];
    if (d === 'auto' || d === ',' || d === ';' || d === '\t' || d === '|') this.delimiter.set(d);
    if (typeof s['header'] === 'boolean') this.header.set(s['header']);
    if (typeof s['trim'] === 'boolean') this.trim.set(s['trim']);
    if (typeof s['layout'] === 'string' && s['layout']) {
      try {
        this.columns.set(layoutFromJson(s['layout']));
      } catch {
        // link modificato a mano: tracciato ignorato
      }
    }
  }
}
