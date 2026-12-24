// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrintButton, type PrintParam } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { toCsv } from '../iban-partita-iva/detect';
import {
  EQUAL,
  FULL_TABLE,
  MAX_EXPENSES,
  MAX_NAME,
  MAX_TABLES,
  MAX_UNITS,
  buildStatement,
  byTable,
  formatMoney,
  plainAmount,
  removeTable,
  type Condo,
  type Expense,
  type Problem,
} from './ripartizione-spese-condominio';
import { RSC_DICTIONARIES } from './ripartizione-spese-condominio.i18n';
import { SHARE_SCHEMA, decodeCondo, encodeCondo } from './ripartizione-spese-condominio.share';

const MAX_SHOWN_PROBLEMS = 6;

function emptyCondo(): Condo {
  return {
    tables: [''],
    units: [0, 1, 2].map(() => ({ name: '', shares: [''] })),
    expenses: [{ label: '', amount: '', table: 0 }],
  };
}

@Component({
  selector: 'app-ripartizione-spese-condominio',
  imports: [ShareLink, PrivacyNote, PrintButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ripartizione-spese-condominio.page.html',
  styleUrl: './ripartizione-spese-condominio.page.scss',
})
export class RipartizioneSpeseCondominioPage {
  protected readonly i18n = inject(I18nService);

  protected readonly equal = EQUAL;
  protected readonly maxName = MAX_NAME;
  protected readonly maxTables = MAX_TABLES;
  protected readonly maxUnits = MAX_UNITS;
  protected readonly maxExpenses = MAX_EXPENSES;
  protected readonly condo = signal<Condo>(emptyCondo());

  protected readonly statement = computed(() => buildStatement(this.condo(), this.i18n.lang()));
  /** Senza importi né millesimi sbagliati non si mostrano errori, solo il suggerimento. */
  protected readonly started = computed(
    () =>
      this.condo().expenses.some((e) => e.amount.trim() !== '') ||
      this.statement().problems.some((p) => p.code === 'share'),
  );
  protected readonly ready = computed(() => this.statement().problems.length === 0);
  protected readonly groups = computed(() => byTable(this.statement(), this.condo().units.length));
  protected readonly problemTexts = computed(() => {
    if (!this.started()) return [];
    const all = this.statement().problems;
    const shown = all.slice(0, MAX_SHOWN_PROBLEMS).map((p) => this.problemText(p));
    return all.length > shown.length
      ? [...shown, this.i18n.t('rsc.err.more', { n: all.length - shown.length })]
      : shown;
  });
  /** Una tabella ancora vuota non è un errore: l'avviso compare dai primi millesimi scritti. */
  protected readonly sumTexts = computed(() =>
    this.statement().sums.flatMap((sum, t) => {
      if (sum === 0) return [];
      const value = formatNumber(sum / 1000, this.i18n.lang(), 3);
      const key = sum === FULL_TABLE ? 'rsc.sum.ok' : 'rsc.sum.wrong';
      return {
        ok: sum === FULL_TABLE,
        text: this.i18n.t(key, { table: this.tableName(t), sum: value }),
      };
    }),
  );
  protected readonly printParams = computed<PrintParam[]>(() =>
    this.condo().tables.map((_, t) => ({
      label: this.tableName(t),
      value: formatNumber(this.statement().sums[t] / 1000, this.i18n.lang(), 3),
    })),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => encodeCondo(this.condo());

  constructor() {
    this.i18n.register(RSC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const condo = decodeCondo(data);
    if (condo) this.condo.set(condo);
  }

  protected tableName(index: number): string {
    if (index === EQUAL) return this.i18n.t('rsc.equal');
    return this.condo().tables[index]?.trim() || this.i18n.t('rsc.table.default', { n: index + 1 });
  }

  protected unitName(index: number): string {
    return (
      this.condo().units[index]?.name.trim() || this.i18n.t('rsc.unit.default', { n: index + 1 })
    );
  }

  protected expenseName(index: number): string {
    return (
      this.condo().expenses[index]?.label.trim() ||
      this.i18n.t('rsc.expense.default', { n: index + 1 })
    );
  }

  protected money(cents: number): string {
    return formatMoney(cents, this.i18n.lang());
  }

  protected hasProblem(code: Problem['code'], a: number, table?: number): boolean {
    return (
      this.started() &&
      this.statement().problems.some(
        (p) =>
          p.code === code &&
          (code === 'share' ? p.unit === a && p.table === table : p.expense === a),
      )
    );
  }

  protected setTable(index: number, value: string): void {
    this.condo.update((c) => ({ ...c, tables: c.tables.map((t, i) => (i === index ? value : t)) }));
  }

  protected addTable(): void {
    if (this.condo().tables.length >= MAX_TABLES) return;
    this.condo.update((c) => ({
      ...c,
      tables: [...c.tables, ''],
      units: c.units.map((u) => ({ ...u, shares: [...u.shares, ''] })),
    }));
  }

  protected dropTable(index: number): void {
    this.condo.update((c) => removeTable(c, index));
  }

  protected setUnitName(index: number, name: string): void {
    this.condo.update((c) => ({
      ...c,
      units: c.units.map((u, i) => (i === index ? { ...u, name } : u)),
    }));
  }

  protected setShare(index: number, table: number, value: string): void {
    this.condo.update((c) => ({
      ...c,
      units: c.units.map((u, i) =>
        i === index ? { ...u, shares: u.shares.map((s, t) => (t === table ? value : s)) } : u,
      ),
    }));
  }

  protected addUnit(): void {
    if (this.condo().units.length >= MAX_UNITS) return;
    this.condo.update((c) => ({
      ...c,
      units: [...c.units, { name: '', shares: c.tables.map(() => '') }],
    }));
  }

  protected removeUnit(index: number): void {
    if (this.condo().units.length <= 1) return;
    this.condo.update((c) => ({ ...c, units: c.units.filter((_, i) => i !== index) }));
  }

  protected setExpense<K extends keyof Expense>(index: number, key: K, value: Expense[K]): void {
    this.condo.update((c) => ({
      ...c,
      expenses: c.expenses.map((e, i) => (i === index ? { ...e, [key]: value } : e)),
    }));
  }

  protected setExpenseTable(index: number, value: string): void {
    this.setExpense(index, 'table', Number(value));
  }

  protected addExpense(): void {
    if (this.condo().expenses.length >= MAX_EXPENSES) return;
    this.condo.update((c) => ({
      ...c,
      expenses: [...c.expenses, { label: '', amount: '', table: 0 }],
    }));
  }

  protected removeExpense(index: number): void {
    if (this.condo().expenses.length <= 1) return;
    this.condo.update((c) => ({ ...c, expenses: c.expenses.filter((_, i) => i !== index) }));
  }

  protected clear(): void {
    this.condo.set(emptyCondo());
  }

  /** Una riga per unità con una colonna per ogni spesa, poi il totale; in coda la riga dei totali. */
  protected download(): void {
    if (!this.ready()) return;
    const lang = this.i18n.lang();
    const s = this.statement();
    const rows = [
      [
        this.i18n.t('rsc.unit'),
        ...s.rows.map((r) => `${this.expenseName(r.index)} (${this.tableName(r.table)})`),
        this.i18n.t('rsc.total'),
      ],
      ...this.condo().units.map((_, u) => [
        this.unitName(u),
        ...s.rows.map((r) => plainAmount(r.parts[u], lang)),
        plainAmount(s.totals[u], lang),
      ]),
      [
        this.i18n.t('rsc.total'),
        ...s.rows.map((r) => plainAmount(r.cents, lang)),
        plainAmount(s.total, lang),
      ],
    ];
    // BOM: Excel riconosce così l'UTF-8
    const text = '\ufeff' + toCsv(rows, lang === 'it' ? ';' : ',');
    saveBytes(
      new TextEncoder().encode(text),
      this.i18n.t('rsc.file') + '.csv',
      'text/csv;charset=utf-8',
    );
  }

  private problemText(p: Problem): string {
    return this.i18n.t('rsc.err.' + p.code, {
      unit: p.unit === undefined ? '' : this.unitName(p.unit),
      table: p.table === undefined ? '' : this.tableName(p.table),
      expense: p.expense === undefined ? '' : this.expenseName(p.expense),
    });
  }
}
