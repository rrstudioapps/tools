// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText, parseCsv } from '../csv-json-converter/convert-io';
import {
  AGGS, CONVENTIONS, MAX_FILTER_VALUES, MAX_TEXT, PERCENTS, PivotError, SHOWN_ROWS, SORTS, canPercent, csvNumber, detectConvention,
  distinctValues, isNumericColumn, pivot, toCsv, toPercent, toTable, type Agg, type Convention, type Percent, type PivotResult,
  type Sort, type Table,
} from './pivot-table';
import { PVT_DICTIONARIES } from './pivot-table.i18n';
import { SHARE_SCHEMA } from './pivot-table.share';

@Component({
  selector: 'app-pivot-table',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pivot-table.page.html',
  styleUrl: './pivot-table.page.scss',
})
export class PivotTablePage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private parseToken = 0;

  protected readonly aggs = AGGS;
  protected readonly percents = PERCENTS;
  protected readonly sorts = SORTS;
  protected readonly conventions = CONVENTIONS;
  protected readonly maxText = MAX_TEXT;

  protected readonly text = signal('');
  protected readonly header = signal(true);
  /** Colonne per posizione; -1 = nessuna (per la prima riga: automatica), -2 = valore automatico. */
  protected readonly row = signal(-1);
  protected readonly row2 = signal(-1);
  protected readonly col = signal(-1);
  protected readonly value = signal(-2);
  protected readonly agg = signal<Agg>('sum');
  protected readonly percent = signal<Percent>('none');
  protected readonly sort = signal<Sort>('label-asc');
  protected readonly numbers = signal<'auto' | Convention>('auto');
  protected readonly filterField = signal(-1);
  private readonly excluded = signal<ReadonlySet<string>>(new Set());
  private readonly matrix = signal<string[][]>([]);
  protected readonly fileError = signal('');

  private readonly parsed = computed<{ table: Table | null; error: string }>(() => {
    const m = this.matrix();
    if (!m.length) return { table: null, error: '' };
    try {
      return { table: toTable(m, this.header()), error: '' };
    } catch (e) {
      return { table: null, error: this.errorText(e) };
    }
  });
  protected readonly table = computed(() => this.parsed().table);
  protected readonly columns = computed(() => this.table()?.columns ?? []);

  private readonly convention = computed<Convention>(() => {
    const chosen = this.numbers();
    if (chosen !== 'auto') return chosen;
    const t = this.table();
    return detectConvention(t ? t.rows.slice(0, 2000).flat() : [], this.i18n.lang());
  });

  private inRange(i: number): boolean {
    return i >= 0 && i < this.columns().length;
  }
  protected readonly rowField = computed(() => (this.inRange(this.row()) ? this.row() : 0));
  protected readonly row2Field = computed(() => (this.inRange(this.row2()) && this.row2() !== this.rowField() ? this.row2() : -1));
  protected readonly colField = computed(() => (this.inRange(this.col()) ? this.col() : -1));
  protected readonly valueField = computed(() => {
    const v = this.value();
    const t = this.table();
    if (!t || v === -1) return -1;
    if (this.inRange(v)) return v;
    return t.columns.findIndex((_, i) => i !== this.rowField() && isNumericColumn(t, i, this.convention()));
  });
  /** Senza campo valore si possono solo contare le righe. */
  protected readonly usedAgg = computed<Agg>(() => (this.valueField() < 0 ? 'count' : this.agg()));
  protected readonly percentAllowed = computed(() => canPercent(this.usedAgg()));
  protected readonly usedPercent = computed<Percent>(() => (this.percentAllowed() ? this.percent() : 'none'));

  protected readonly filterValues = computed(() => {
    const t = this.table();
    if (!t || !this.inRange(this.filterField())) return null;
    const all = distinctValues(t, this.filterField());
    const excluded = this.excluded();
    return { total: all.length, items: all.slice(0, MAX_FILTER_VALUES).map((v) => ({ value: v, on: !excluded.has(v) })) };
  });

  private readonly computedPivot = computed<{ result: PivotResult | null; error: string }>(() => {
    const t = this.table();
    if (!t) return { result: null, error: '' };
    const rows = [this.rowField(), this.row2Field()].filter((i) => i >= 0);
    try {
      return {
        result: pivot(t, {
          rows,
          col: this.colField() < 0 ? null : this.colField(),
          value: this.valueField() < 0 ? null : this.valueField(),
          agg: this.usedAgg(),
          filter: this.inRange(this.filterField()) ? { field: this.filterField(), excluded: this.excluded() } : null,
          sort: this.sort(),
          convention: this.convention(),
        }),
        error: '',
      };
    } catch (e) {
      return { result: null, error: this.errorText(e) };
    }
  });
  private readonly shown = computed(() => {
    const r = this.computedPivot().result;
    return r ? toPercent(r, this.usedPercent()) : null;
  });
  protected readonly error = computed(() => this.fileError() || this.parsed().error || this.computedPivot().error);

  private readonly headings = computed(() => {
    const names = this.columns();
    const rows = [this.rowField(), this.row2Field()].filter((i) => i >= 0).map((i) => names[i]);
    const agg = this.i18n.t('pvt.agg.' + this.usedAgg());
    const total = this.colField() < 0 ? (this.valueField() < 0 ? agg : `${agg}: ${names[this.valueField()]}`) : this.i18n.t('pvt.total');
    return { rows, total };
  });

  protected readonly grid = computed(() => {
    const r = this.shown();
    if (!r) return null;
    const lang = this.i18n.lang();
    const pct = this.usedPercent() !== 'none';
    const fmt = (v: number | null) => (v === null ? '' : formatNumber(v, lang, pct ? 1 : 4) + (pct ? '%' : ''));
    const h = this.headings();
    return {
      rowHeads: h.rows,
      colHeads: r.colKeys.map((k) => this.label(k)),
      totalHead: h.total,
      body: r.rowKeys.slice(0, SHOWN_ROWS).map((key, i) => ({ id: JSON.stringify(key), keys: key.map((k) => this.label(k)), cells: r.cells[i].map(fmt), total: fmt(r.rowTotals[i]) })),
      foot: r.colTotals.map(fmt),
      grand: fmt(r.grand),
      hidden: Math.max(0, r.rowKeys.length - SHOWN_ROWS),
      records: r.records,
      ignored: r.ignored,
      groups: r.rowKeys.length,
    };
  });

  protected readonly csv = computed(() => {
    const r = this.shown();
    if (!r) return '';
    const lang = this.i18n.lang();
    const pct = this.usedPercent() !== 'none';
    const num = (v: number | null) => (v === null ? '' : csvNumber(v, lang, pct ? 2 : 6) + (pct ? '%' : ''));
    const h = this.headings();
    const totalLabel = this.i18n.t('pvt.total');
    return toCsv(
      [
        [...h.rows, ...r.colKeys.map((k) => this.label(k)), h.total],
        ...r.rowKeys.map((key, i) => [...key.map((k) => this.label(k)), ...r.cells[i].map(num), num(r.rowTotals[i])]),
        [totalLabel, ...h.rows.slice(1).map(() => ''), ...r.colTotals.map(num), num(r.grand)],
      ],
      lang === 'it' ? ';' : ',',
    );
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    header: this.header, row: this.row, row2: this.row2, col: this.col, value: this.value,
    agg: this.agg, percent: this.percent, sort: this.sort, numbers: this.numbers,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(PVT_DICTIONARIES);
    effect(() => {
      const text = this.text();
      if (!this.isBrowser) return;
      const token = ++this.parseToken;
      if (!text.trim()) {
        this.matrix.set([]);
        return;
      }
      void parseCsv(text, 'auto').then((r) => {
        if (token === this.parseToken) this.matrix.set(r.rows);
      });
    });
  }

  protected setText(value: string): void {
    this.fileError.set('');
    if (value.length > MAX_TEXT) {
      this.fileError.set(this.i18n.t('pvt.err.big'));
      return;
    }
    this.text.set(value);
  }

  protected async loadFile(file: File): Promise<void> {
    if (file.size > MAX_TEXT) {
      this.fileError.set(this.i18n.t('pvt.err.big'));
      return;
    }
    try {
      this.setText(decodeText(await file.arrayBuffer()));
      this.excluded.set(new Set());
    } catch {
      this.fileError.set(this.i18n.t('pvt.err.read'));
    }
  }

  protected example(): void {
    this.setText(this.i18n.t('pvt.example'));
    this.header.set(true);
    this.row.set(0);
    this.row2.set(-1);
    this.col.set(2);
    this.value.set(3);
    this.filterField.set(-1);
    this.excluded.set(new Set());
  }

  protected clear(): void {
    this.setText('');
    this.row.set(-1);
    this.row2.set(-1);
    this.col.set(-1);
    this.value.set(-2);
    this.filterField.set(-1);
    this.excluded.set(new Set());
  }

  protected setFilterField(i: number): void {
    this.filterField.set(i);
    this.excluded.set(new Set());
  }

  protected toggle(value: string, on: boolean): void {
    this.excluded.update((set) => {
      const next = new Set(set);
      if (on) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  protected label(value: string): string {
    return value === '' ? this.i18n.t('pvt.blank') : value;
  }

  protected download(): void {
    const csv = this.csv();
    // BOM: Excel riconosce così l'UTF-8
    if (csv) saveBytes(new TextEncoder().encode('﻿' + csv), this.i18n.t('pvt.file') + '.csv', 'text/csv;charset=utf-8');
  }

  private errorText(e: unknown): string {
    return this.i18n.t('pvt.err.' + (e instanceof PivotError ? e.code : 'read'));
  }
}
