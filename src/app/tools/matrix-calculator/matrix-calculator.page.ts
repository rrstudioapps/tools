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
  MatrixError, addMatrices, convertSeparators, determinant, formatFrac, inverse, multiply, parseMatrix, power, rref, transpose,
  type Frac, type Matrix, type RowStep,
} from './matrix-calculator';
import { MTX_DICTIONARIES } from './matrix-calculator.i18n';
import { SHARE_SCHEMA } from './matrix-calculator.share';

type Op = 'add' | 'sub' | 'mul' | 'transpose' | 'det' | 'inverse' | 'rank' | 'rref' | 'power';
type Format = 'fraction' | 'decimal';

interface Result {
  matrix?: Matrix;
  value?: Frac;
  rank?: number;
  steps: RowStep[];
}

@Component({
  selector: 'app-matrix-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './matrix-calculator.page.html',
  styleUrl: './matrix-calculator.page.scss',
})
export class MatrixCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly ops: Op[] = ['add', 'sub', 'mul', 'transpose', 'det', 'inverse', 'rank', 'rref', 'power'];
  protected readonly a = signal('');
  protected readonly b = signal('');
  protected readonly op = signal<Op>('mul');
  protected readonly exp = signal('2');
  protected readonly format = signal<Format>('fraction');
  protected readonly needsB = computed(() => ['add', 'sub', 'mul'].includes(this.op()));
  protected readonly formats = computed<SegmentOption<Format>[]>(() => [
    { value: 'fraction', label: this.i18n.t('mtx.format.fraction') },
    { value: 'decimal', label: this.i18n.t('mtx.format.decimal') },
  ]);

  protected readonly result = signal<Result | null>(null);
  private readonly failure = signal<MatrixError | null>(null);
  protected readonly error = computed(() => {
    const e = this.failure();
    return e ? this.i18n.t('mtx.err.' + e.code, e.params) : '';
  });
  /** Matrice alla quale si riferisce l'errore di lettura, per segnare il campo giusto. */
  protected readonly badField = computed(() => String(this.failure()?.params['m'] ?? ''));

  protected readonly cells = computed(() => {
    const m = this.result()?.matrix;
    return m ? m.map((row) => row.map((x) => this.show(x))) : null;
  });

  protected readonly stepLines = computed(() =>
    (this.result()?.steps ?? []).map((s) => {
      if (s.kind === 'swap') return `R${s.a} ↔ R${s.b}`;
      if (s.kind === 'scale') return `R${s.row} ← (${this.show(s.factor)}) · R${s.row}`;
      return `R${s.row} ← R${s.row} − (${this.show(s.factor)}) · R${s.from}`;
    }),
  );

  protected readonly copyText = computed(() => {
    const r = this.result();
    if (!r) return '';
    const cells = this.cells();
    if (cells) return cells.map((row) => row.join('\t')).join('\n');
    return r.value ? this.show(r.value) : String(r.rank);
  });

  // Link di condivisione (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { a: this.a, b: this.b, op: this.op, exp: this.exp, format: this.format };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), dec: this.i18n.lang() });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const from = data['dec'] === 'en' ? 'en' : data['dec'] === 'it' ? 'it' : this.i18n.lang();
    this.a.update((t) => convertSeparators(t, from, this.i18n.lang()));
    this.b.update((t) => convertSeparators(t, from, this.i18n.lang()));
    this.reset();
  }

  constructor() {
    this.i18n.register(MTX_DICTIONARIES);
  }

  protected show(x: Frac): string {
    return formatFrac(x, this.format(), this.i18n.lang());
  }

  /** Un risultato non resta a video se cambiano i dati da cui viene. */
  protected reset(): void {
    this.result.set(null);
    this.failure.set(null);
  }

  protected edit(target: 'a' | 'b' | 'exp', value: string): void {
    this[target].set(value);
    this.reset();
  }

  protected setOp(value: Op): void {
    this.op.set(value);
    this.reset();
  }

  protected example(): void {
    this.a.set('2 1 1\n1 3 2\n1 0 0');
    this.b.set('1 0 2\n0 1 1\n1 1 0');
    this.reset();
  }

  protected clear(): void {
    this.a.set('');
    this.b.set('');
    this.reset();
  }

  protected swap(): void {
    const a = this.a();
    this.a.set(this.b());
    this.b.set(a);
    this.reset();
  }

  protected useAsA(): void {
    const m = this.result()?.matrix;
    if (!m) return;
    this.a.set(m.map((row) => row.map((x) => formatFrac(x, 'fraction', 'en')).join(' ')).join('\n'));
    this.reset();
  }

  protected calculate(): void {
    this.reset();
    try {
      this.result.set(this.compute());
    } catch (e) {
      if (!(e instanceof MatrixError)) throw e;
      this.failure.set(e);
    }
  }

  private compute(): Result {
    const lang = this.i18n.lang();
    const a = parseMatrix(this.a(), lang, 'A');
    const b = (): Matrix => parseMatrix(this.b(), lang, 'B');
    switch (this.op()) {
      case 'add':
        return { matrix: addMatrices(a, b()), steps: [] };
      case 'sub':
        return { matrix: addMatrices(a, b(), -1), steps: [] };
      case 'mul':
        return { matrix: multiply(a, b()), steps: [] };
      case 'transpose':
        return { matrix: transpose(a), steps: [] };
      case 'det':
        return { value: determinant(a), steps: [] };
      case 'inverse':
        return inverse(a);
      case 'rank': {
        const r = rref(a);
        return { rank: r.rank, steps: r.steps };
      }
      case 'rref': {
        const r = rref(a);
        return { matrix: r.matrix, steps: r.steps };
      }
      case 'power': {
        const text = this.exp().trim().replace('−', '-');
        return { matrix: power(a, /^[+-]?\d+$/.test(text) ? Number(text) : NaN), steps: [] };
      }
    }
  }
}
