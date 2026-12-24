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
  MAX_INPUT,
  formatDecimal,
  formatFrac,
  formatMixed,
  operate,
  parseFraction,
  readingSteps,
  toDecimal,
  type Frac,
  type FracError,
  type Op,
  type Step,
} from './fraction-calculator';
import { FRC_DICTIONARIES } from './fraction-calculator.i18n';
import { SHARE_SCHEMA } from './fraction-calculator.share';

type Mode = 'op' | 'convert';
type Field = 'a' | 'b' | 'x';

type Outcome =
  | { kind: 'empty' }
  | { kind: 'error'; error: Exclude<FracError, 'empty'>; field: Field }
  | { kind: 'ok'; value: Frac; steps: Step[] };

@Component({
  selector: 'app-fraction-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fraction-calculator.page.html',
  styleUrl: './fraction-calculator.page.scss',
})
export class FractionCalculatorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;
  protected readonly ops: { value: Op; symbol: string }[] = [
    { value: 'add', symbol: '+' },
    { value: 'sub', symbol: '−' },
    { value: 'mul', symbol: '×' },
    { value: 'div', symbol: '÷' },
  ];

  protected readonly mode = signal<Mode>('op');
  protected readonly a = signal('');
  protected readonly op = signal<Op>('add');
  protected readonly b = signal('');
  protected readonly x = signal('');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'op', label: this.i18n.t('frc.mode.op') },
    { value: 'convert', label: this.i18n.t('frc.mode.convert') },
  ]);

  protected readonly outcome = computed<Outcome>(() => {
    if (this.mode() === 'convert') {
      const p = parseFraction(this.x());
      if (!p.ok) return p.error === 'empty' ? { kind: 'empty' } : { kind: 'error', error: p.error, field: 'x' };
      return { kind: 'ok', value: p.value, steps: readingSteps(p) };
    }
    const a = parseFraction(this.a());
    const b = parseFraction(this.b());
    // prima gli errori di scrittura, poi i campi ancora vuoti
    if (!a.ok && a.error !== 'empty') return { kind: 'error', error: a.error, field: 'a' };
    if (!b.ok && b.error !== 'empty') return { kind: 'error', error: b.error, field: 'b' };
    if (!a.ok || !b.ok) return { kind: 'empty' };
    const r = operate(a, this.op(), b);
    return r.ok ? { kind: 'ok', value: r.value, steps: r.steps } : { kind: 'error', error: r.error, field: 'b' };
  });

  protected readonly result = computed(() => {
    const o = this.outcome();
    if (o.kind !== 'ok') return null;
    return {
      fraction: formatFrac(o.value),
      mixed: formatMixed(o.value),
      decimal: formatDecimal(toDecimal(o.value), this.i18n.lang()),
      steps: o.steps,
    };
  });

  protected readonly errorField = computed(() => {
    const o = this.outcome();
    return o.kind === 'error' ? o.field : null;
  });
  protected readonly errorText = computed(() => {
    const o = this.outcome();
    return o.kind === 'error' ? this.i18n.t('frc.err.' + o.error) : '';
  });

  // Link di condivisione: i valori digitati stanno nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, a: this.a, op: this.op, b: this.b, x: this.x };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(FRC_DICTIONARIES);
  }

  protected setOp(value: string): void {
    this.op.set(value as Op);
  }

  protected clear(): void {
    this.a.set('');
    this.b.set('');
    this.x.set('');
  }
}
