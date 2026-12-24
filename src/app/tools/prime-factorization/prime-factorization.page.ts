// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  PrimeError, divisors, factorize, gcd, lcm, parseList, parseNumber, primesBetween, type Factor,
} from './prime-factorization';
import { PFZ_DICTIONARIES } from './prime-factorization.i18n';
import { SHARE_SCHEMA } from './prime-factorization.share';

type Mode = 'factor' | 'gcd' | 'range';

type Result =
  | { kind: 'factor'; n: bigint; factors: Factor[]; divisors: bigint[]; sum: bigint }
  | { kind: 'gcd'; gcd: bigint; lcm: bigint; items: { n: bigint; factors: Factor[] }[] }
  | { kind: 'range'; primes: bigint[] };

/** Oltre questo numero l'elenco a video si ferma (la copia resta completa). */
const SHOWN = 1000;

const expression = (factors: Factor[]): string => factors.map((f) => (f.e > 1 ? `${f.p}^${f.e}` : `${f.p}`)).join(' × ');

@Component({
  selector: 'app-prime-factorization',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './prime-factorization.page.html',
  styleUrl: './prime-factorization.page.scss',
})
export class PrimeFactorizationPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('factor');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'factor', label: this.i18n.t('pfz.mode.factor') },
    { value: 'gcd', label: this.i18n.t('pfz.mode.gcd') },
    { value: 'range', label: this.i18n.t('pfz.mode.range') },
  ]);
  protected readonly num = signal('');
  protected readonly list = signal('');
  protected readonly from = signal('1');
  protected readonly to = signal('100');
  protected readonly shownMax = SHOWN;

  protected readonly result = signal<Result | null>(null);
  private readonly failure = signal<PrimeError | null>(null);
  protected readonly error = computed(() => {
    const e = this.failure();
    return e ? this.i18n.t('pfz.err.' + e.code, { v: e.value }) : '';
  });

  protected readonly copyText = computed(() => {
    const r = this.result();
    if (!r) return '';
    switch (r.kind) {
      case 'factor':
        return r.factors.length ? `${r.n} = ${expression(r.factors)}` : String(r.n);
      case 'gcd':
        return `${this.i18n.t('pfz.gcd')}: ${r.gcd}\n${this.i18n.t('pfz.lcm')}: ${r.lcm}`;
      case 'range':
        return r.primes.join('\n');
    }
  });

  // Link di condivisione (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, num: this.num, list: this.list, from: this.from, to: this.to };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.reset();
  }

  constructor() {
    this.i18n.register(PFZ_DICTIONARIES);
  }

  protected reset(): void {
    this.result.set(null);
    this.failure.set(null);
  }

  protected edit(target: 'num' | 'list' | 'from' | 'to', value: string): void {
    this[target].set(value);
    this.reset();
  }

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.reset();
  }

  protected clear(): void {
    this.num.set('');
    this.list.set('');
    this.from.set('');
    this.to.set('');
    this.reset();
  }

  protected calculate(): void {
    this.reset();
    try {
      this.result.set(this.compute());
    } catch (e) {
      if (!(e instanceof PrimeError)) throw e;
      this.failure.set(e);
    }
  }

  private compute(): Result {
    switch (this.mode()) {
      case 'factor': {
        const n = parseNumber(this.num());
        const factors = factorize(n);
        const all = n === 0n ? [] : divisors(factors);
        return { kind: 'factor', n, factors, divisors: all, sum: all.reduce((s, d) => s + d, 0n) };
      }
      case 'gcd': {
        const numbers = parseList(this.list());
        return {
          kind: 'gcd',
          gcd: numbers.reduce(gcd),
          lcm: numbers.reduce(lcm),
          items: numbers.map((n) => ({ n, factors: factorize(n) })),
        };
      }
      case 'range':
        return { kind: 'range', primes: primesBetween(parseNumber(this.from()), parseNumber(this.to())) };
    }
  }

  protected isPrimeResult(r: Extract<Result, { kind: 'factor' }>): boolean {
    return r.factors.length === 1 && r.factors[0].e === 1;
  }

  protected verdict(r: Extract<Result, { kind: 'factor' }>): string {
    if (r.n < 2n) return this.i18n.t('pfz.neither', { v: String(r.n) });
    return this.i18n.t(this.isPrimeResult(r) ? 'pfz.prime' : 'pfz.composite', { v: String(r.n) });
  }

  protected expr(factors: Factor[]): string {
    return expression(factors);
  }

  protected head(values: bigint[]): string {
    return values.slice(0, SHOWN).join(', ');
  }

  protected joined(values: bigint[]): string {
    return values.join(', ');
  }
}
