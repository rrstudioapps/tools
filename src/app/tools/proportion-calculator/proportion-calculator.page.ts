// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { PRP_DICTIONARIES } from './proportion-calculator.i18n';
import { SHARE_SCHEMA } from './proportion-calculator.share';
import {
  MAX_FACTORS, TERMS, compoundRule, ruleOfThree, solveProportion, splitProportionally,
  type Factor, type PrpError, type Term,
} from './proportion-calculator';

type Mode = 'proportion' | 'three' | 'compound' | 'split';
interface Outcome {
  error?: string;
  value?: string;
  steps?: string;
}

const START_TERMS: Record<Term, string> = { a: '2', b: '3', c: '10', d: '' };

@Component({
  selector: 'app-proportion-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proportion-calculator.page.html',
  styleUrl: './proportion-calculator.page.scss',
})
export class ProportionCalculatorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly letters = TERMS;
  protected readonly maxFactors = MAX_FACTORS;

  protected readonly mode = signal<Mode>('proportion');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['proportion', 'three', 'compound', 'split'] as const).map((value) => ({ value, label: this.i18n.t('prp.mode.' + value) })),
  );

  protected readonly terms = signal<Record<Term, string>>({ ...START_TERMS });
  protected readonly three = signal({ a1: '3', b1: '12', a2: '5' });
  protected readonly inverse = signal(false);
  protected readonly base = signal('10');
  protected readonly factors = signal<Factor[]>([
    { name: '', from: '6', to: '4', inverse: true },
    { name: '', from: '8', to: '10', inverse: true },
  ]);
  protected readonly total = signal('1000');
  protected readonly list = signal('Anna 2\nBruno 3\nCarla 5');
  protected readonly splitInverse = signal(false);

  protected readonly proportion = computed<Outcome>(() => {
    const r = solveProportion(this.terms(), this.i18n.lang());
    if (!r.ok) return { error: this.message(r.error) };
    const { unknown, x, values } = r.value;
    const [p, q, d] = ({ a: ['b', 'c', 'd'], b: ['a', 'd', 'c'], c: ['a', 'd', 'b'], d: ['b', 'c', 'a'] } as const)[unknown];
    const f = (n: number) => this.fmt(n);
    return {
      value: f(x),
      steps: `${unknown} = ${p} × ${q} ÷ ${d} = ${f(values[p])} × ${f(values[q])} ÷ ${f(values[d])} = ${f(x)}`,
    };
  });
  protected readonly unknownTerm = computed<Term | null>(() => {
    const empty = TERMS.filter((t) => this.terms()[t].trim() === '');
    return empty.length === 1 ? empty[0] : null;
  });

  protected readonly ruleResult = computed<Outcome>(() => {
    const t = this.three();
    const inverse = this.inverse();
    const r = ruleOfThree(t.a1, t.b1, t.a2, inverse, this.i18n.lang());
    if (!r.ok) return { error: this.message(r.error) };
    const { x, a1, b1, a2 } = r.value;
    const [m, d] = inverse ? [a1, a2] : [a2, a1];
    return { value: this.fmt(x), steps: `x = ${this.fmt(b1)} × ${this.fmt(m)} ÷ ${this.fmt(d)} = ${this.fmt(x)}` };
  });

  protected readonly compoundResult = computed<Outcome>(() => {
    const r = compoundRule(this.base(), this.factors(), this.i18n.lang());
    if (!r.ok) return { error: this.message(r.error, r.line) };
    const { x, base, ratios } = r.value;
    const parts = ratios.map(([n, d]) => `(${this.fmt(n)} ÷ ${this.fmt(d)})`).join(' × ');
    return { value: this.fmt(x), steps: `x = ${this.fmt(base)} × ${parts} = ${this.fmt(x)}` };
  });

  protected readonly split = computed(() => splitProportionally(this.total(), this.list(), this.splitInverse(), this.i18n.lang()));
  protected readonly splitError = computed(() => {
    const r = this.split();
    return r.ok ? '' : this.message(r.error, r.line);
  });
  protected readonly splitRows = computed(() => {
    const r = this.split();
    if (!r.ok) return [];
    return r.value.rows.map((row, i) => ({
      name: row.name || this.i18n.t('prp.split.unnamed', { n: i + 1 }),
      weight: this.fmt(row.weight),
      percent: this.fmt(row.fraction * 100, 2) + '%',
      amount: this.money(row.cents),
    }));
  });
  protected readonly splitTotal = computed(() => {
    const r = this.split();
    return r.ok ? this.money(r.value.totalCents) : '';
  });
  protected readonly splitText = computed(() => this.splitRows().map((r) => `${r.name}\t${r.amount}`).join('\n'));

  protected setTerm(term: Term, value: string): void {
    this.terms.update((t) => ({ ...t, [term]: value }));
  }
  protected setThree(key: 'a1' | 'b1' | 'a2', value: string): void {
    this.three.update((t) => ({ ...t, [key]: value }));
  }
  protected setFactor<K extends keyof Factor>(index: number, key: K, value: Factor[K]): void {
    this.factors.update((list) => list.map((f, i) => (i === index ? { ...f, [key]: value } : f)));
  }
  protected addFactor(): void {
    if (this.factors().length < MAX_FACTORS) this.factors.update((l) => [...l, { name: '', from: '', to: '', inverse: false }]);
  }
  protected removeFactor(index: number): void {
    this.factors.update((l) => l.filter((_, i) => i !== index));
  }

  /** Svuota i campi della modalità corrente. */
  protected clear(): void {
    switch (this.mode()) {
      case 'proportion':
        this.terms.set({ a: '', b: '', c: '', d: '' });
        break;
      case 'three':
        this.three.set({ a1: '', b1: '', a2: '' });
        break;
      case 'compound':
        this.base.set('');
        this.factors.set([{ name: '', from: '', to: '', inverse: false }]);
        break;
      case 'split':
        this.total.set('');
        this.list.set('');
        break;
    }
  }

  private message(error: PrpError, line?: number): string {
    const text = this.i18n.t('prp.err.' + error);
    return line ? this.i18n.t('prp.err.line', { n: line, msg: text }) : text;
  }
  private fmt(n: number, decimals = 6): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }
  /** Centesimi interi → testo con sempre due decimali. */
  private money(cents: number): string {
    const lang = this.i18n.lang();
    const units = formatNumber(Math.trunc(cents / 100), lang, 0);
    return `${units}${lang === 'it' ? ',' : '.'}${String(cents % 100).padStart(2, '0')}`;
  }

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const t = this.terms();
    const three = this.three();
    const factors = this.factors();
    return {
      mode: this.mode(),
      terms: TERMS.map((k) => t[k].slice(0, 30)),
      three: [three.a1, three.b1, three.a2].map((v) => v.slice(0, 30)),
      inverse: this.inverse(),
      base: this.base().slice(0, 30),
      names: factors.map((f) => f.name.slice(0, 40)),
      from: factors.map((f) => f.from.slice(0, 30)),
      to: factors.map((f) => f.to.slice(0, 30)),
      inv: factors.map((f) => (f.inverse ? '1' : '0')),
      total: this.total().slice(0, 30),
      list: this.list().slice(0, 4000),
      splitInverse: this.splitInverse(),
    };
  };
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{
      mode: Mode; terms: string[]; three: string[]; inverse: boolean; base: string;
      names: string[]; from: string[]; to: string[]; inv: string[]; total: string; list: string; splitInverse: boolean;
    }>;
    if (s.mode) this.mode.set(s.mode);
    if (s.terms?.length === 4) this.terms.set({ a: s.terms[0], b: s.terms[1], c: s.terms[2], d: s.terms[3] });
    if (s.three?.length === 3) this.three.set({ a1: s.three[0], b1: s.three[1], a2: s.three[2] });
    if (s.inverse !== undefined) this.inverse.set(s.inverse);
    if (s.base !== undefined) this.base.set(s.base);
    if (s.from?.length) {
      this.factors.set(s.from.map((from, i) => ({ name: s.names?.[i] ?? '', from, to: s.to?.[i] ?? '', inverse: s.inv?.[i] === '1' })));
    }
    if (s.total !== undefined) this.total.set(s.total);
    if (s.list !== undefined) this.list.set(s.list);
    if (s.splitInverse !== undefined) this.splitInverse.set(s.splitInverse);
  }

  constructor() {
    this.i18n.register(PRP_DICTIONARIES);
  }
}
