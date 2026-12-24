// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  COEFFICIENTS,
  MAX_COEFF_LENGTH,
  VARS,
  polynomialText,
  readCoefficients,
  solvePolynomial,
  solveSystem,
  type Kind,
  type Root,
} from './equation-solver';
import { EQS_DICTIONARIES } from './equation-solver.i18n';
import { SHARE_SCHEMA } from './equation-solver.share';

interface FieldRow {
  /** Posizione nell'elenco dei coefficienti. */
  index: number;
  label: string;
}

const SUBSCRIPTS = ['₁', '₂', '₃'];

@Component({
  selector: 'app-equation-solver',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './equation-solver.page.html',
  styleUrl: './equation-solver.page.scss',
})
export class EquationSolverPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxLength = MAX_COEFF_LENGTH;
  protected readonly kinds: Kind[] = ['linear', 'quadratic', 'cubic', 'sys2', 'sys3'];

  protected readonly kind = signal<Kind>('quadratic');
  protected readonly coeffs = signal<string[]>([]);

  protected readonly size = computed<0 | 2 | 3>(() => (this.kind() === 'sys2' ? 2 : this.kind() === 'sys3' ? 3 : 0));

  /** Campi raggruppati per equazione: una riga sola per i polinomi, una per equazione nei sistemi. */
  protected readonly rows = computed<FieldRow[][]>(() => {
    const n = this.size();
    if (n === 0) {
      const count = COEFFICIENTS[this.kind()];
      return [Array.from({ length: count }, (_, index) => ({ index, label: 'abcd'[index] }))];
    }
    return Array.from({ length: n }, (_, r) =>
      Array.from({ length: n + 1 }, (_, c) => ({ index: r * (n + 1) + c, label: c < n ? VARS[c] : '=' })),
    );
  });

  private readonly read = computed(() => readCoefficients(this.coeffs(), COEFFICIENTS[this.kind()]));
  protected readonly errorIndex = computed(() => {
    const r = this.read();
    return r.ok ? -1 : r.index;
  });
  protected readonly errorText = computed(() => {
    const r = this.read();
    return r.ok ? '' : this.i18n.t('eqs.err.' + r.error);
  });

  protected readonly poly = computed(() => {
    const r = this.read();
    if (!r.ok || r.empty || this.size() !== 0) return null;
    const solution = solvePolynomial(r.values);
    const lines = solution.roots.map((root, i) => {
      const name = solution.roots.length === 1 ? 'x' : 'x' + SUBSCRIPTS[i];
      const approx = this.approx(root);
      return {
        name,
        exact: root.exact,
        // l'approssimazione si ripete solo se aggiunge qualcosa alla forma esatta
        approx: root.exact === approx ? null : approx,
        multiplicity: root.multiplicity,
      };
    });
    return { equation: `${polynomialText(r.values)} = 0`, solution, lines };
  });

  protected readonly system = computed(() => {
    const r = this.read();
    const n = this.size();
    if (!r.ok || r.empty || n === 0) return null;
    const solution = solveSystem(r.values, n);
    const lines = solution.solution.map((v) => {
      const approx = v.value === null ? null : formatNumber(v.value, this.i18n.lang(), 10);
      return { name: v.name, exact: v.text, approx: approx === v.text ? null : approx };
    });
    return { solution, lines };
  });

  protected readonly copyText = computed(() => {
    const p = this.poly();
    if (p) return p.lines.map((l) => `${l.name} = ${l.exact ?? l.approx}`).join('\n');
    return this.system()?.lines.map((l) => `${l.name} = ${l.exact}`).join('\n') ?? '';
  });

  // Link di condivisione: tipo e coefficienti stanno nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { kind: this.kind, coeffs: this.coeffs };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(EQS_DICTIONARIES);
  }

  protected setKind(value: string): void {
    this.kind.set(value as Kind);
    // i coefficienti di un tipo non hanno lo stesso significato in un altro
    this.coeffs.set([]);
  }

  protected setCoeff(index: number, value: string): void {
    this.coeffs.update((list) => {
      const next = Array.from({ length: COEFFICIENTS[this.kind()] }, (_, i) => list[i] ?? '');
      next[index] = value;
      return next;
    });
  }

  protected fieldLabel(row: number, field: FieldRow): string {
    if (this.size() === 0) return this.i18n.t('eqs.coeff', { name: field.label });
    return field.label === '='
      ? this.i18n.t('eqs.sys.constant', { n: row + 1 })
      : this.i18n.t('eqs.sys.coeff', { name: field.label, n: row + 1 });
  }

  protected clear(): void {
    this.coeffs.set([]);
  }

  private approx(root: Root): string {
    const lang = this.i18n.lang();
    const num = (v: number): string => formatNumber(v, lang, 10);
    if (root.im === 0) return num(root.re);
    const im = num(Math.abs(root.im));
    const sign = root.im < 0 ? '-' : '+';
    const imaginary = im === '1' ? 'i' : `${im}i`;
    if (root.re === 0) return (root.im < 0 ? '-' : '') + imaginary;
    return `${num(root.re)} ${sign} ${imaginary}`;
  }
}
