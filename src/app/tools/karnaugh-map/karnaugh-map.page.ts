// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { LogicError, productOfSums, sumOfProducts, type Implicant, type Notation } from '../truth-table/truth-table';
import {
  DEFAULT_NAMES, InputError, MAX_VARS, MIN_VARS, binary, cellsFromExpression, cellsFromTerms, cellsFromText, cellsToText,
  emptyCells, groupCells, indices, layout, nextValue, parseNames, solve, type Value,
} from './karnaugh-map';
import { KMP_DICTIONARIES } from './karnaugh-map.i18n';
import { SHARE_SCHEMA } from './karnaugh-map.share';

type Show = 'sop' | 'pos';

@Component({
  selector: 'app-karnaugh-map',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './karnaugh-map.page.html',
  styleUrl: './karnaugh-map.page.scss',
})
export class KarnaughMapPage {
  protected readonly i18n = inject(I18nService);

  protected readonly counts = Array.from({ length: MAX_VARS - MIN_VARS + 1 }, (_, i) => MIN_VARS + i);
  protected readonly cells = signal<Value[]>(emptyCells(4));
  protected readonly names = signal<string[]>(DEFAULT_NAMES.slice(0, 4));
  protected readonly namesText = signal(DEFAULT_NAMES.slice(0, 4).join(', '));
  protected readonly notation = signal<Notation>('algebra');
  protected readonly show = signal<Show>('sop');
  protected readonly minterms = signal('');
  protected readonly dontCares = signal('');
  protected readonly expression = signal('');
  protected readonly namesError = signal('');
  protected readonly termsError = signal('');
  protected readonly exprError = signal('');

  protected readonly count = computed(() => this.names().length);
  protected readonly grid = computed(() => layout(this.names()));
  private readonly solution = computed(() => solve(this.cells(), this.count()));
  protected readonly sop = computed(() => sumOfProducts(this.solution().sop, this.names(), this.notation()));
  protected readonly pos = computed(() => productOfSums(this.solution().pos, this.names(), this.notation()));

  /** Gruppi visibili, numerati, con il termine che rappresentano; il gruppo che copre tutto non si elenca. */
  protected readonly groups = computed(() => {
    const show = this.show();
    const n = this.count();
    const term = (p: Implicant): string =>
      show === 'sop' ? sumOfProducts([p], this.names(), this.notation()) : productOfSums([p], this.names(), this.notation());
    return this.solution()[show].map((p, i) => ({ n: i + 1, term: term(p), cells: groupCells(p, n) }));
  });

  /** Per ogni casella i numeri dei gruppi che la contengono. */
  protected readonly membership = computed(() => this.cells().map((_, m) => this.groups().filter((g) => g.cells.includes(m)).map((g) => g.n)));

  protected readonly current = computed(() => {
    const list = (v: Value): string => indices(this.cells(), v).join(', ') || this.i18n.t('kmp.none');
    return this.i18n.t('kmp.current', { on: list('1'), dc: list('x') });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    cells: cellsToText(this.cells()),
    names: this.names().join(','),
    notation: this.notation(),
    show: this.show(),
  });

  constructor() {
    this.i18n.register(KMP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['notation'] === 'algebra' || s['notation'] === 'logic' || s['notation'] === 'code') this.notation.set(s['notation']);
    if (s['show'] === 'sop' || s['show'] === 'pos') this.show.set(s['show']);
    if (typeof s['cells'] !== 'string' || typeof s['names'] !== 'string') return;
    const cells = cellsFromText(s['cells']);
    if (!cells) return;
    try {
      this.setNames(parseNames(s['names'], Math.log2(cells.length)));
      this.cells.set(cells);
    } catch {
      // link modificato a mano: resta la mappa vuota
    }
  }

  private setNames(names: string[]): void {
    this.names.set(names);
    this.namesText.set(names.join(', '));
    this.namesError.set('');
  }

  protected setCount(n: number): void {
    const names = this.names().slice(0, n);
    for (const extra of DEFAULT_NAMES) if (names.length < n && !names.includes(extra)) names.push(extra);
    // cambiando il numero di variabili i mintermini cambiano significato: la mappa riparte vuota
    this.cells.set(emptyCells(n));
    this.setNames(names);
    this.termsError.set('');
  }

  protected applyNames(): void {
    try {
      this.setNames(parseNames(this.namesText(), this.count()));
    } catch (e) {
      this.namesError.set(this.errorText(e));
    }
  }

  protected toggle(m: number): void {
    this.cells.update((c) => c.map((v, i) => (i === m ? nextValue(v) : v)));
  }

  protected clear(): void {
    this.cells.set(emptyCells(this.count()));
    this.minterms.set('');
    this.dontCares.set('');
    this.expression.set('');
    this.termsError.set('');
    this.exprError.set('');
  }

  protected applyTerms(): void {
    try {
      this.cells.set(cellsFromTerms(this.minterms(), this.dontCares(), this.count()));
      this.termsError.set('');
    } catch (e) {
      this.termsError.set(this.errorText(e));
    }
  }

  protected applyExpression(): void {
    try {
      const r = cellsFromExpression(this.expression());
      this.setNames(r.names);
      this.cells.set(r.cells);
      this.exprError.set('');
    } catch (e) {
      this.exprError.set(this.errorText(e));
    }
  }

  private errorText(e: unknown): string {
    if (e instanceof InputError) return this.i18n.t('kmp.err.' + e.code, { detail: e.detail });
    if (e instanceof LogicError) return this.i18n.t('kmp.err.expr.' + e.code, { pos: e.pos, token: e.token });
    throw e;
  }

  protected symbol(v: Value): string {
    return v === 'x' ? 'X' : v;
  }

  protected assignment(m: number): string {
    const bits = binary(m, this.count());
    return this.names().map((name, i) => `${name}=${bits[i]}`).join(', ');
  }
}
