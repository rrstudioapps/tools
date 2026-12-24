// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LogicError, MAX_LENGTH, MAX_MIN_VARS, MAX_SUBS, MAX_VARS, classify, compare, format, minimize, parse, productOfSums, rowValues,
  rowsWhere, subexpressions, sumOfProducts, toCsv, truthValues, variables, type Notation,
} from './truth-table';
import { TRU_DICTIONARIES } from './truth-table.i18n';
import { SHARE_SCHEMA } from './truth-table.share';

const DEFAULT_EXPR = '(A and B) or not C';

@Component({
  selector: 'app-truth-table',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './truth-table.page.html',
  styleUrl: './truth-table.page.scss',
})
export class TruthTablePage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxLength = MAX_LENGTH;
  protected readonly maxVars = MAX_VARS;
  protected readonly ops = ['¬', '∧', '∨', '⊕', '→', '↔', '(', ')'];

  protected readonly expr = signal(DEFAULT_EXPR);
  protected readonly other = signal('');
  protected readonly notation = signal<Notation>('logic');
  protected readonly steps = signal(false);
  private readonly exprInput = viewChild.required<ElementRef<HTMLInputElement>>('exprInput');

  protected readonly notations = computed<SegmentOption<Notation>[]>(() =>
    (['logic', 'code', 'algebra'] as const).map((value) => ({ value, label: this.i18n.t('tru.notation.' + value) })),
  );

  private readonly parsed = computed(() => this.read(this.expr()));
  private readonly parsedOther = computed(() => (this.other().trim() === '' ? null : this.read(this.other())));
  protected readonly error = computed(() => this.message(this.parsed().error));
  protected readonly otherError = computed(() => this.message(this.parsedOther()?.error));

  /** Tabella dell'espressione principale: non dipende dalla notazione. */
  private readonly data = computed(() => {
    const { node, vars } = this.parsed();
    if (!node || !vars) return null;
    return { node, vars, values: truthValues(node, vars) };
  });

  protected readonly summary = computed(() => {
    const d = this.data();
    if (!d) return '';
    return this.i18n.t('tru.kind.' + classify(d.values), { n: d.values.filter(Boolean).length, total: d.values.length });
  });

  protected readonly table = computed(() => {
    const d = this.data();
    if (!d) return null;
    const n = this.notation();
    const subs = this.steps() ? subexpressions(d.node).slice(0, MAX_SUBS) : [];
    const subValues = subs.map((s) => truthValues(s, d.vars));
    const header = [...d.vars, ...subs.map((s) => format(s, n)), format(d.node, n)];
    const rows = d.values.map((v, row) => [...rowValues(d.vars, row), ...subValues.map((s) => s[row]), v].map((b) => (b ? '1' : '0')));
    return { header, rows };
  });

  protected readonly tsv = computed(() => {
    const t = this.table();
    return t ? [t.header, ...t.rows].map((r) => r.join('\t')).join('\n') : '';
  });

  private readonly minimal = computed(() => {
    const d = this.data();
    if (!d || d.vars.length > MAX_MIN_VARS) return null;
    return { sop: minimize(rowsWhere(d.values, true), d.vars.length), pos: minimize(rowsWhere(d.values, false), d.vars.length) };
  });
  protected readonly tooManyForMin = computed(() => (this.data()?.vars.length ?? 0) > MAX_MIN_VARS);
  protected readonly approx = computed(() => {
    const m = this.minimal();
    return !!m && !(m.sop.exact && m.pos.exact);
  });
  protected readonly minLimit = MAX_MIN_VARS;

  protected readonly forms = computed(() => {
    const d = this.data();
    if (!d) return [];
    const n = this.notation();
    const m = this.minimal();
    const full = (wanted: boolean) => rowsWhere(d.values, wanted).map((value) => ({ value, mask: 0 }));
    const out = [
      { id: 'dnf', text: sumOfProducts(full(true), d.vars, n) },
      { id: 'cnf', text: productOfSums(full(false), d.vars, n) },
    ];
    if (m) out.unshift({ id: 'min.sop', text: sumOfProducts(m.sop.terms, d.vars, n) }, { id: 'min.pos', text: productOfSums(m.pos.terms, d.vars, n) });
    return out;
  });

  protected readonly equivalence = computed(() => {
    const a = this.parsed().node;
    const b = this.parsedOther()?.node;
    if (!a || !b) return null;
    try {
      const r = compare(a, b);
      const bit = (v: boolean) => (v ? '1' : '0');
      return {
        same: r.different === 0,
        text: r.different === 0 ? this.i18n.t('tru.eq.same') : this.i18n.t('tru.eq.diff', { n: r.different, total: 1 << r.vars.length }),
        example: r.example
          ? this.i18n.t('tru.eq.example', {
              values: r.vars.map((v, i) => `${v}=${bit(r.example!.values[i])}`).join(', ') || this.i18n.t('tru.eq.constant'),
              a: bit(r.example.a),
              b: bit(r.example.b),
            })
          : '',
      };
    } catch (e) {
      if (!(e instanceof LogicError)) throw e;
      return { same: false, text: this.message(e), example: '' };
    }
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ expr: this.expr(), other: this.other(), notation: this.notation(), steps: this.steps() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['expr'] === 'string') this.expr.set(data['expr']);
    if (typeof data['other'] === 'string') this.other.set(data['other']);
    const n = data['notation'];
    if (n === 'logic' || n === 'code' || n === 'algebra') this.notation.set(n);
    if (typeof data['steps'] === 'boolean') this.steps.set(data['steps']);
  }

  constructor() {
    this.i18n.register(TRU_DICTIONARIES);
  }

  /** Inserisce un simbolo al posto della selezione e rimette il cursore dopo. */
  protected insert(op: string): void {
    const el = this.exprInput().nativeElement;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const next = el.value.slice(0, start) + op + el.value.slice(end);
    if (next.length > MAX_LENGTH) return;
    el.value = next;
    this.expr.set(next);
    el.focus();
    el.setSelectionRange(start + op.length, start + op.length);
  }

  protected clear(): void {
    this.expr.set('');
    this.other.set('');
  }

  protected download(): void {
    const t = this.table();
    if (!t) return;
    // Excel italiano si aspetta il punto e virgola; il BOM fa leggere i simboli come UTF-8
    const csv = '\uFEFF' + toCsv(t.header, t.rows, this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode(csv), this.i18n.t('tru.filename'), 'text/csv;charset=utf-8');
  }

  private read(src: string) {
    try {
      const node = parse(src);
      return { node, vars: variables(node), error: undefined };
    } catch (e) {
      if (!(e instanceof LogicError)) throw e;
      return { node: undefined, vars: undefined, error: e };
    }
  }

  private message(e: LogicError | undefined): string {
    return e ? this.i18n.t('tru.err.' + e.code, { pos: e.pos, token: e.token, max: MAX_VARS }) : '';
  }
}
