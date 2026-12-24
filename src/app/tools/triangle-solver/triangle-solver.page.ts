// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { CASES, DRAW_H, DRAW_W, FIELDS, drawing, solveTriangle, type TriCase, type Triangle } from './triangle-solver';
import { TRI_DICTIONARIES } from './triangle-solver.i18n';
import { SHARE_SCHEMA } from './triangle-solver.share';

/** Valori di esempio di ogni caso, usati quando si cambia tipo di dati. */
const EXAMPLES: Record<TriCase, [string, string, string]> = {
  sss: ['3', '4', '5'],
  sas: ['5', '7', '60'],
  asa: ['40', '60', '10'],
  aas: ['40', '60', '8'],
  ssa: ['6', '10', '30'],
};

interface Row {
  id: string;
  label: string;
  value: string;
}

interface Solution {
  rows: Row[];
  summary: string;
  text: string;
  draw: ReturnType<typeof drawing>;
}

@Component({
  selector: 'app-triangle-solver',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './triangle-solver.page.html',
  styleUrl: './triangle-solver.page.scss',
})
export class TriangleSolverPage {
  protected readonly i18n = inject(I18nService);
  protected readonly cases = CASES;
  protected readonly viewBox = `0 0 ${DRAW_W} ${DRAW_H}`;

  protected readonly kind = signal<TriCase>('sss');
  private readonly v1 = signal(EXAMPLES.sss[0]);
  private readonly v2 = signal(EXAMPLES.sss[1]);
  private readonly v3 = signal(EXAMPLES.sss[2]);
  private readonly values: WritableSignal<string>[] = [this.v1, this.v2, this.v3];

  protected readonly fields = computed(() =>
    FIELDS[this.kind()].map((name, i) => {
      const angle = /[A-C]/.test(name);
      const text = this.values[i]();
      const n = parseDecimal(text, this.i18n.lang());
      return {
        i,
        text,
        label: this.i18n.t(angle ? 'tri.angle' : 'tri.side', { n: name }),
        n,
        invalid: text.trim() !== '' && (n === null || n <= 0 || (angle && n >= 180)),
      };
    }),
  );

  private readonly result = computed(() => {
    const [a, b, c] = this.fields().map((f) => f.n);
    if (a === null || b === null || c === null) return null;
    return solveTriangle(this.kind(), [a, b, c]);
  });

  protected readonly errorText = computed(() => {
    if (this.fields().some((f) => f.text.trim() !== '' && f.n === null)) return this.i18n.t('tri.err.number');
    const r = this.result();
    return r && !r.ok ? this.i18n.t('tri.err.' + r.error) : '';
  });

  protected readonly solutions = computed<Solution[]>(() => {
    const r = this.result();
    return r?.ok ? r.solutions.map((t) => this.describe(t)) : [];
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { kind: this.kind, v1: this.v1, v2: this.v2, v3: this.v3 };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(TRI_DICTIONARIES);
  }

  protected setKind(value: string): void {
    const kind = CASES.find((c) => c === value);
    if (!kind) return;
    this.kind.set(kind);
    EXAMPLES[kind].forEach((v, i) => this.values[i].set(v));
  }

  protected setValue(i: number, value: string): void {
    this.values[i].set(value);
  }

  protected clear(): void {
    this.values.forEach((v) => v.set(''));
  }

  private describe(t: Triangle): Solution {
    const lang = this.i18n.lang();
    const num = (n: number) => formatNumber(n, lang, 6);
    const ang = (n: number) => formatNumber(n, lang, 4) + '°';
    const row = (id: string, key: string, value: string, n?: string): Row => ({ id, label: this.i18n.t(key, n ? { n } : {}), value });
    const rows: Row[] = [
      ...(['a', 'b', 'c'] as const).map((n) => row(n, 'tri.side', num(t[n]), n)),
      ...(['A', 'B', 'C'] as const).map((n) => row('ang-' + n, 'tri.angle.out', ang(t[n]), n)),
      row('area', 'tri.area', num(t.area)),
      row('perimeter', 'tri.perimeter', num(t.perimeter)),
      ...(['a', 'b', 'c'] as const).map((n) => row('h' + n, 'tri.height', num(t[`h${n}`]), n)),
      ...(['a', 'b', 'c'] as const).map((n) => row('m' + n, 'tri.median', num(t[`m${n}`]), n)),
      row('r', 'tri.inradius', num(t.r)),
      row('R', 'tri.circumradius', num(t.R)),
    ];
    const summary = this.i18n.t('tri.summary', {
      s: this.i18n.t('tri.sides.' + t.sides),
      a: this.i18n.t('tri.angles.' + t.angles),
    });
    return { rows, summary, text: [summary, ...rows.map((r) => `${r.label}: ${r.value}`)].join('\n'), draw: drawing(t) };
  }
}
