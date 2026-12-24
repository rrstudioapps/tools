// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { convertSeparators } from '../matrix-calculator/matrix-calculator';
import {
  PLOT_SIZE, VectorError, add, angle, arrows, cross, cross2, dot, formatValue, formatVector,
  norm, parseInputs, projection, relation, subtract, triple, unit, type Parsed, type Vector,
} from './vector-calculator';
import { VEC_DICTIONARIES } from './vector-calculator.i18n';
import { SHARE_SCHEMA } from './vector-calculator.share';

interface Row {
  id: string;
  label: string;
  value: string;
}

@Component({
  selector: 'app-vector-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vector-calculator.page.html',
  styleUrl: './vector-calculator.page.scss',
})
export class VectorCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly a = signal('3 1');
  protected readonly b = signal('1 2');
  protected readonly c = signal('');
  protected readonly fields = [
    { id: 'a', name: 'A', value: this.a, optional: false },
    { id: 'b', name: 'B', value: this.b, optional: true },
    { id: 'c', name: 'C', value: this.c, optional: true },
  ];
  protected readonly size = PLOT_SIZE;
  protected readonly half = PLOT_SIZE / 2;

  private readonly parsed = computed<{ data: Parsed | null; error: VectorError | null }>(() => {
    try {
      return { data: parseInputs({ a: this.a(), b: this.b(), c: this.c() }, this.i18n.lang()), error: null };
    } catch (e) {
      if (!(e instanceof VectorError)) throw e;
      return { data: null, error: e };
    }
  });

  /** Campo vuoto non è un errore: si mostra solo l'invito a scrivere. */
  protected readonly error = computed(() => {
    const e = this.parsed().error;
    return e && e.code !== 'empty' ? this.i18n.t('vec.err.' + e.code, e.params) : '';
  });
  protected readonly errorField = computed(() => String(this.parsed().error?.params['v'] ?? ''));

  protected readonly rows = computed<Row[]>(() => {
    const data = this.parsed().data;
    if (!data) return [];
    const { a, b, c } = data;
    const lang = this.i18n.lang();
    const num = (n: number) => formatValue(n, lang);
    const vec = (v: Vector) => formatVector(v, lang);
    const rows: Row[] = [];
    const push = (id: string, label: string, value: string) => rows.push({ id, label, value });
    const named = [['A', a], ['B', b], ['C', c]].filter((x): x is [string, Vector] => x[1] !== null);

    for (const [name, v] of named) push('norm-' + name, this.i18n.t('vec.res.norm', { v: name }), num(norm(v)));
    if (b) {
      push('sum', 'A + B', vec(add(a, b)));
      push('diff', 'A − B', vec(subtract(a, b)));
      if (c) push('sum3', 'A + B + C', vec(add(add(a, b), c)));
      push('dot', this.i18n.t('vec.res.dot'), num(dot(a, b)));
      const t = angle(a, b);
      push(
        'angle',
        this.i18n.t('vec.res.angle'),
        t === null ? this.i18n.t('vec.res.undefined') : `${num((t * 180) / Math.PI)}° (${num(t)} rad)`,
      );
      push('relation', this.i18n.t('vec.res.relation'), this.i18n.t('vec.rel.' + relation(a, b)));
      if (a.length === 3) {
        const x = cross(a, b);
        push('cross', this.i18n.t('vec.res.cross'), vec(x));
        push('area', this.i18n.t('vec.res.area'), num(norm(x)));
        if (c) push('triple', this.i18n.t('vec.res.triple'), num(triple(a, b, c)));
      } else if (a.length === 2) {
        const z = cross2(a, b);
        push('cross', this.i18n.t('vec.res.cross2'), num(z));
        push('area', this.i18n.t('vec.res.area'), num(Math.abs(z)));
      }
      for (const [id, from, onto, pair] of [['proj-ab', a, b, { v: 'A', w: 'B' }], ['proj-ba', b, a, { v: 'B', w: 'A' }]] as const) {
        const p = projection(from, onto);
        push(
          id,
          this.i18n.t('vec.res.proj', pair),
          p ? this.i18n.t('vec.res.projValue', { vec: vec(p.vector), len: num(p.scalar) }) : this.i18n.t('vec.res.undefined'),
        );
      }
    }
    for (const [name, v] of named) {
      const u = unit(v);
      push('unit-' + name, this.i18n.t('vec.res.unit', { v: name }), u ? vec(u) : this.i18n.t('vec.res.undefined'));
    }
    return rows;
  });

  /** Disegno solo per i vettori nel piano. */
  protected readonly plot = computed(() => {
    const data = this.parsed().data;
    if (!data || data.a.length !== 2) return [];
    const { a, b, c } = data;
    const list: Parameters<typeof arrows>[0] = [{ name: 'A', kind: 'a', v: a }];
    if (b) list.push({ name: 'B', kind: 'b', v: b }, { name: 'A+B', kind: 'sum', v: add(a, b) });
    if (c) list.push({ name: 'C', kind: 'c', v: c });
    return arrows(list);
  });

  /** Alternativa testuale del disegno. */
  protected readonly plotLabel = computed(() =>
    this.i18n.t('vec.plot.label', { list: this.plot().map((p) => p.name).join(', ') }),
  );

  protected readonly copyText = computed(() => this.rows().map((r) => `${r.label}: ${r.value}`).join('\n'));

  // Link di condivisione: i testi dei campi, nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { a: this.a, b: this.b, c: this.c };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), lang: this.i18n.lang() });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const from = data['lang'] === 'en' ? 'en' : 'it';
    for (const s of [this.a, this.b, this.c]) s.set(convertSeparators(s(), from, this.i18n.lang()));
  }

  constructor() {
    this.i18n.register(VEC_DICTIONARIES);
  }

  protected clear(): void {
    this.a.set('');
    this.b.set('');
    this.c.set('');
  }
}
