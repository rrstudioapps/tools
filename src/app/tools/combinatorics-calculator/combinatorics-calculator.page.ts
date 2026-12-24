// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_BINOMIAL_N, MAX_COUNT, MAX_DAYS, MAX_PEOPLE, MAX_TRIALS, atLeastOne, binomial, birthdayPeople, birthdayShared, counts,
  describeBig, formatPercent, multinomial, noneOf, parseCount, parseGroups, parseProbability, trialsFor,
} from './combinatorics-calculator';
import { CMB_DICTIONARIES } from './combinatorics-calculator.i18n';
import { SHARE_SCHEMA } from './combinatorics-calculator.share';

type Mode = 'count' | 'groups' | 'binomial' | 'atleast' | 'birthday';

/** Una riga del risultato: `full` è il numero esatto da mostrare a richiesta, quando è troppo lungo. */
interface Row {
  id: string;
  label: string;
  formula: string;
  value: string;
  note: string;
  full: string;
}

interface Outcome {
  rows: Row[];
  error: string;
  /** Campo sbagliato, per aria-invalid. */
  field: string;
}

@Component({
  selector: 'app-combinatorics-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './combinatorics-calculator.page.html',
  styleUrl: './combinatorics-calculator.page.scss',
})
export class CombinatoricsCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('count');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['count', 'groups', 'binomial', 'atleast', 'birthday'] as const).map((value) => ({ value, label: this.i18n.t('cmb.mode.' + value) })),
  );

  protected readonly n = signal('49');
  protected readonly k = signal('6');
  protected readonly word = signal('MISSISSIPPI');
  protected readonly trials = signal('10');
  protected readonly prob = signal('50%');
  protected readonly successes = signal('5');
  protected readonly attempts = signal('4');
  protected readonly target = signal('50%');
  protected readonly people = signal('23');
  protected readonly days = signal('365');

  protected readonly outcome = computed<Outcome>(() => {
    // campi tutti vuoti (dopo «Azzera»): nessun errore, solo l'invito a scrivere
    if (this.fieldsOf(this.mode()).every((s) => s().trim() === '')) return this.ok([]);
    switch (this.mode()) {
      case 'count':
        return this.countOutcome();
      case 'groups':
        return this.groupsOutcome();
      case 'binomial':
        return this.binomialOutcome();
      case 'atleast':
        return this.atLeastOutcome();
      case 'birthday':
        return this.birthdayOutcome();
    }
  });

  protected readonly copyText = computed(() =>
    this.outcome().rows.map((r) => `${r.label}: ${r.full || r.value}`).join('\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, n: this.n, k: this.k, word: this.word, trials: this.trials, prob: this.prob, successes: this.successes,
    attempts: this.attempts, target: this.target, people: this.people, days: this.days,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CMB_DICTIONARIES);
  }

  private fieldsOf(mode: Mode) {
    return {
      count: [this.n, this.k],
      groups: [this.word],
      binomial: [this.trials, this.prob, this.successes],
      atleast: [this.prob, this.attempts],
      birthday: [this.people],
    }[mode];
  }

  protected clear(): void {
    for (const s of [this.n, this.k, this.word, this.trials, this.prob, this.successes, this.attempts, this.target, this.people, this.days]) s.set('');
  }

  private fail(field: string, key: string, params?: Record<string, string | number>): Outcome {
    return { rows: [], error: this.i18n.t('cmb.err.' + key, params), field };
  }

  private ok(rows: Row[]): Outcome {
    return { rows, error: '', field: '' };
  }

  private row(id: string, value: string, formula = '', note = '', full = ''): Row {
    return { id, label: this.i18n.t('cmb.res.' + id), value, formula, note, full };
  }

  private bigRow(id: string, value: bigint, formula: string): Row {
    const d = describeBig(value, this.i18n.lang());
    if (d.exact !== null) return this.row(id, d.exact, formula);
    return this.row(id, `≈ ${d.mantissa} × 10^${d.exponent}`, formula, this.i18n.t('cmb.res.digits', { n: d.digits }), value.toString());
  }

  private percent(id: string, p: number, formula = ''): Row {
    const lang = this.i18n.lang();
    // «1 su N» aiuta a leggere le probabilità piccole
    const note = p > 1e-15 && p < 0.1 ? this.i18n.t('cmb.res.oneIn', { x: formatNumber(1 / p, lang, 1) }) : '';
    return this.row(id, formatPercent(p, lang), formula, note);
  }

  private readProb(text: string): number | null {
    return parseProbability(text, (s) => parseDecimal(s, this.i18n.lang()));
  }

  private countOutcome(): Outcome {
    const n = parseCount(this.n(), MAX_COUNT);
    if (n === null) return this.fail('n', 'count', { max: MAX_COUNT });
    const k = parseCount(this.k(), MAX_COUNT);
    if (k === null) return this.fail('k', 'count', { max: MAX_COUNT });
    const c = counts(n, k);
    return this.ok([
      this.bigRow('combinations', c.combinations, 'C(n, k) = n! / (k! · (n−k)!)'),
      this.bigRow('combinationsRep', c.combinationsRep, 'C(n+k−1, k)'),
      this.bigRow('arrangements', c.arrangements, 'D(n, k) = n! / (n−k)!'),
      this.bigRow('arrangementsRep', c.arrangementsRep, 'nᵏ'),
      this.bigRow('permutations', c.permutations, 'n!'),
    ]);
  }

  private groupsOutcome(): Outcome {
    const g = parseGroups(this.word());
    if (!g) return this.fail('word', 'word', { max: MAX_COUNT });
    const formula = g.sizes.length <= 12 ? `${g.total}! / (${g.sizes.map((s) => s + '!').join(' · ')})` : '';
    return this.ok([this.bigRow('anagrams', multinomial(g.sizes), formula)]);
  }

  private binomialOutcome(): Outcome {
    const n = parseCount(this.trials(), MAX_BINOMIAL_N);
    if (n === null) return this.fail('trials', 'count', { max: MAX_BINOMIAL_N });
    const p = this.readProb(this.prob());
    if (p === null) return this.fail('prob', 'prob');
    const k = parseCount(this.successes(), n);
    if (k === null) return this.fail('successes', 'successes', { max: n });
    const b = binomial(n, p, k);
    const lang = this.i18n.lang();
    return this.ok([
      this.percent('exactly', b.exactly, 'P(X = k) = C(n, k) · pᵏ · (1−p)ⁿ⁻ᵏ'),
      this.percent('atMost', b.atMost, 'P(X ≤ k)'),
      this.percent('atLeast', b.atLeast, 'P(X ≥ k)'),
      this.row('mean', formatNumber(b.mean, lang, 4), 'n · p'),
      this.row('deviation', formatNumber(b.deviation, lang, 4), '√(n · p · (1−p))'),
    ]);
  }

  private atLeastOutcome(): Outcome {
    const p = this.readProb(this.prob());
    if (p === null) return this.fail('prob', 'prob');
    const n = parseCount(this.attempts(), MAX_TRIALS);
    if (n === null) return this.fail('attempts', 'count', { max: MAX_TRIALS });
    const t = this.readProb(this.target());
    if (t === null || t <= 0 || t >= 1) return this.fail('target', 'target');
    const some = atLeastOne(p, n);
    const needed = trialsFor(p, t);
    return this.ok([
      this.percent('some', some, '1 − (1−p)ⁿ'),
      this.percent('none', noneOf(p, n), '(1−p)ⁿ'),
      this.row('needed', needed === null ? this.i18n.t('cmb.res.never') : formatNumber(needed, this.i18n.lang(), 0)),
    ]);
  }

  private birthdayOutcome(): Outcome {
    const people = parseCount(this.people(), MAX_PEOPLE);
    if (people === null || people < 1) return this.fail('people', 'positive', { max: MAX_PEOPLE });
    const days = parseCount(this.days(), MAX_DAYS);
    if (days === null || days < 1) return this.fail('days', 'positive', { max: MAX_DAYS });
    const lang = this.i18n.lang();
    return this.ok([
      this.percent('shared', birthdayShared(people, days), '1 − d! / ((d−n)! · dⁿ)'),
      this.percent('yours', atLeastOne(1 / days, people - 1), '1 − (1 − 1/d)ⁿ⁻¹'),
      this.row('half', formatNumber(birthdayPeople(days, 0.5), lang, 0)),
      this.row('sure', formatNumber(birthdayPeople(days, 0.99), lang, 0)),
    ]);
  }
}
