// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_COUNT, MAX_DEN, MAX_NUMBER, MAX_SEED, MAX_TABLE, MIN_DEN, MIN_TABLE, OPS, parseInteger, timesTable, worksheet,
  type Carry, type Exercise, type Fraction, type Op,
} from './math-worksheets';
import { MWS_DICTIONARIES } from './math-worksheets.i18n';
import { MAX_TITLE, SHARE_SCHEMA } from './math-worksheets.share';

type Mode = 'sheet' | 'table';
type Bound = 'aMin' | 'aMax' | 'bMin' | 'bMax';
/** Pezzo di un'operazione: testo semplice oppure frazione da disegnare. */
type Part = string | Fraction;

@Component({
  selector: 'app-math-worksheets',
  imports: [PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './math-worksheets.page.html',
  styleUrl: './math-worksheets.page.scss',
})
export class MathWorksheetsPage {
  protected readonly i18n = inject(I18nService);
  protected readonly opList = OPS;
  protected readonly limits = { number: MAX_NUMBER, count: MAX_COUNT, seed: MAX_SEED, minDen: MIN_DEN, maxDen: MAX_DEN, minTable: MIN_TABLE, maxTable: MAX_TABLE, title: MAX_TITLE };

  protected readonly mode = signal<Mode>('sheet');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'sheet', label: this.i18n.t('mws.mode.sheet') },
    { value: 'table', label: this.i18n.t('mws.mode.table') },
  ]);
  protected readonly ops = signal<readonly Op[]>(['add']);
  protected readonly bounds = signal<Record<Bound, string>>({ aMin: '1', aMax: '20', bMin: '1', bMax: '10' });
  protected readonly carry = signal<Carry>('any');
  protected readonly remainder = signal(false);
  protected readonly sameDen = signal(true);
  protected readonly maxDenText = signal('10');
  protected readonly countText = signal('30');
  protected readonly columns = signal(3);
  protected readonly seedText = signal('1');
  protected readonly sizeText = signal('10');
  protected readonly blank = signal(false);
  protected readonly solutions = signal(true);
  protected readonly title = signal('');

  protected readonly rangeFields: readonly Bound[] = ['aMin', 'aMax', 'bMin', 'bMax'];
  protected readonly needsRanges = computed(() => this.ops().some((o) => o !== 'frac'));

  protected readonly count = computed(() => parseInteger(this.countText(), 1, MAX_COUNT));
  protected readonly seed = computed(() => parseInteger(this.seedText(), 0, MAX_SEED));
  protected readonly maxDen = computed(() => parseInteger(this.maxDenText(), MIN_DEN, MAX_DEN));
  protected readonly size = computed(() => parseInteger(this.sizeText(), MIN_TABLE, MAX_TABLE));
  private readonly numbers = computed(() => {
    const b = this.bounds();
    const n = (k: Bound) => parseInteger(b[k], 0, MAX_NUMBER);
    return { aMin: n('aMin'), aMax: n('aMax'), bMin: n('bMin'), bMax: n('bMax') };
  });

  /** Errori per campo: la chiave è l'identificativo del campo, il valore il messaggio. */
  protected readonly errors = computed(() => {
    const out: Partial<Record<Bound | 'ops' | 'count' | 'seed' | 'maxDen' | 'size', string>> = {};
    if (this.mode() === 'table') {
      if (this.size() === null) out.size = this.i18n.t('mws.err.size', { min: MIN_TABLE, max: MAX_TABLE });
      return out;
    }
    if (!this.ops().length) out.ops = this.i18n.t('mws.err.ops');
    if (this.count() === null) out.count = this.i18n.t('mws.err.count', { max: MAX_COUNT });
    if (this.seed() === null) out.seed = this.i18n.t('mws.err.seed', { max: MAX_SEED });
    if (this.ops().includes('frac') && this.maxDen() === null) out.maxDen = this.i18n.t('mws.err.den', { min: MIN_DEN, max: MAX_DEN });
    if (this.needsRanges()) {
      const n = this.numbers();
      for (const k of this.rangeFields) {
        if (n[k] === null) out[k] = this.i18n.t('mws.err.number', { field: this.i18n.t('mws.' + k), max: MAX_NUMBER });
      }
      for (const [min, max] of [['aMin', 'aMax'], ['bMin', 'bMax']] as const) {
        if (n[min] !== null && n[max] !== null && n[min] > n[max]) out[max] = this.i18n.t('mws.err.order', { field: this.i18n.t('mws.' + max) });
      }
    }
    return out;
  });
  protected readonly errorList = computed(() => Object.values(this.errors()));

  protected readonly sheet = computed(() => {
    if (this.mode() !== 'sheet' || this.errorList().length) return null;
    const n = this.numbers();
    const w = worksheet({
      ops: this.ops(),
      a: { min: n.aMin ?? 0, max: n.aMax ?? 0 },
      b: { min: n.bMin ?? 0, max: n.bMax ?? 0 },
      carry: this.carry(),
      remainder: this.remainder(),
      sameDen: this.sameDen(),
      maxDen: this.maxDen() ?? MIN_DEN,
      count: this.count()!,
      seed: this.seed()!,
    });
    return { ...w, items: w.exercises.map((e) => this.parts(e)) };
  });
  protected readonly table = computed(() => {
    const size = this.size();
    return this.mode() === 'table' && size !== null ? timesTable(size) : null;
  });
  protected readonly canPrint = computed(() => !!this.table() || !!this.sheet()?.items.length);
  protected readonly emptyOps = computed(() => (this.sheet()?.empty ?? []).map((o) => this.i18n.t('mws.op.' + o)).join(', '));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    ops: this.ops().join(),
    ...this.bounds(),
    carry: this.carry(),
    remainder: this.remainder(),
    sameDen: this.sameDen(),
    maxDen: this.maxDen() ?? 10,
    count: this.count() ?? 30,
    columns: this.columns(),
    seed: this.seed() ?? 1,
    size: this.size() ?? 10,
    blank: this.blank(),
    solutions: this.solutions(),
    title: this.title().slice(0, MAX_TITLE),
  });

  constructor() {
    this.i18n.register(MWS_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { mode, ops, carry, remainder, sameDen, maxDen, count, columns, seed, size, blank, solutions, title } = data;
    if (mode === 'sheet' || mode === 'table') this.mode.set(mode);
    if (typeof ops === 'string') this.ops.set(OPS.filter((o) => ops.split(',').includes(o)));
    for (const k of this.rangeFields) {
      const v = data[k];
      if (typeof v === 'string') this.setBound(k, v);
    }
    if (carry === 'any' || carry === 'with' || carry === 'without') this.carry.set(carry);
    if (typeof remainder === 'boolean') this.remainder.set(remainder);
    if (typeof sameDen === 'boolean') this.sameDen.set(sameDen);
    if (typeof maxDen === 'number') this.maxDenText.set(String(maxDen));
    if (typeof count === 'number') this.countText.set(String(count));
    if (typeof columns === 'number') this.columns.set(columns);
    if (typeof seed === 'number') this.seedText.set(String(seed));
    if (typeof size === 'number') this.sizeText.set(String(size));
    if (typeof blank === 'boolean') this.blank.set(blank);
    if (typeof solutions === 'boolean') this.solutions.set(solutions);
    if (typeof title === 'string') this.title.set(title);
  }

  protected setOp(op: Op, on: boolean): void {
    this.ops.set(OPS.filter((o) => (o === op ? on : this.ops().includes(o))));
  }

  protected setBound(key: Bound, value: string): void {
    this.bounds.update((b) => ({ ...b, [key]: value }));
  }

  protected setCarry(value: string): void {
    this.carry.set(value === 'with' || value === 'without' ? value : 'any');
  }

  protected newSheet(): void {
    this.seedText.set(String(crypto.getRandomValues(new Uint32Array(1))[0] % (MAX_SEED + 1)));
  }

  protected print(): void {
    window.print();
  }

  protected isFraction(p: Part): p is Fraction {
    return typeof p !== 'string';
  }

  /** Domanda e risposta di un esercizio, a pezzi. */
  private parts(e: Exercise): { question: Part[]; answer: Part } {
    if (e.op === 'frac') {
      return { question: [e.x, e.sign === '+' ? '+' : '−', e.y], answer: e.result.d === 1 ? String(e.result.n) : e.result };
    }
    const sign = { add: '+', sub: '−', mul: '×', div: this.i18n.lang() === 'it' ? ':' : '÷' }[e.op];
    const answer =
      e.op === 'div' && this.remainder() ? this.i18n.t('mws.withRest', { q: e.result, r: e.rest }) : String(e.result);
    return { question: [`${e.a} ${sign} ${e.b}`], answer };
  }
}
