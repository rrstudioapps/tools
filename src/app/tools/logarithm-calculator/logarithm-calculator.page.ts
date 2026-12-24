// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { fieldsFor, solve, type DbDir, type DbKind, type Field, type Mode, type PhFrom, type Rule } from './logarithm-calculator';
import { LGC_DICTIONARIES } from './logarithm-calculator.i18n';
import { SHARE_SCHEMA } from './logarithm-calculator.share';

@Component({
  selector: 'app-logarithm-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './logarithm-calculator.page.html',
  styleUrl: './logarithm-calculator.page.scss',
})
export class LogarithmCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('log');
  protected readonly rule = signal<Rule>('product');
  protected readonly kind = signal<DbKind>('power');
  protected readonly dir = signal<DbDir>('toDb');
  protected readonly from = signal<PhFrom>('h');
  protected readonly values: Record<Field, WritableSignal<string>> = {
    base: signal('10'),
    x: signal('1000'),
    y: signal('3'),
    m: signal('100'),
    n: signal('1000'),
    value: signal('2'),
    ref: signal('1'),
    db: signal('3'),
    h: signal('0.001'),
    ph: signal('7'),
    oh: signal('0.001'),
    poh: signal('7'),
  };

  protected readonly modes = computed(() => this.options<Mode>('mode', ['log', 'antilog', 'rules', 'db', 'ph']));
  protected readonly rules = computed(() => this.options<Rule>('rule', ['product', 'quotient', 'power', 'root']));
  protected readonly kinds = computed(() => this.options<DbKind>('kind', ['power', 'amplitude']));
  protected readonly dirs = computed(() => this.options<DbDir>('dir', ['toDb', 'fromDb']));
  protected readonly froms = computed(() => this.options<PhFrom>('from', ['h', 'ph', 'oh', 'poh']));

  protected readonly fields = computed(() =>
    fieldsFor({ mode: this.mode(), dir: this.dir(), from: this.from() }).map((id) => ({ id, label: this.label(id) })),
  );

  private readonly outcome = computed(() => {
    const values = Object.fromEntries(Object.entries(this.values).map(([k, s]) => [k, s()])) as Record<Field, string>;
    return solve(
      { mode: this.mode(), rule: this.rule(), kind: this.kind(), dir: this.dir(), from: this.from(), values },
      this.i18n.lang(),
    );
  });

  protected readonly invalid = computed<Field | null>(() => {
    const o = this.outcome();
    return o.ok ? null : o.field;
  });

  protected readonly error = computed(() => {
    const o = this.outcome();
    return o.ok ? '' : this.i18n.t('lgc.err.' + o.error, { f: this.label(o.field) });
  });

  protected readonly rows = computed(() => {
    const o = this.outcome();
    return o.ok ? o.rows.map((r) => ({ ...r, label: this.i18n.t('lgc.r.' + r.key) })) : [];
  });

  protected readonly steps = computed(() => {
    const o = this.outcome();
    return o.ok ? o.steps : [];
  });

  protected readonly nature = computed(() => {
    const o = this.outcome();
    return o.ok && o.nature ? this.i18n.t('lgc.nature.' + o.nature) : '';
  });

  protected readonly copyText = computed(() => this.rows().map((r) => `${r.label}: ${r.text}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, rule: this.rule, kind: this.kind, dir: this.dir, from: this.from, ...this.values };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(LGC_DICTIONARIES);
  }

  private options<T extends string>(group: string, values: T[]): SegmentOption<T>[] {
    return values.map((value) => ({ value, label: this.i18n.t(`lgc.${group}.${value}`) }));
  }

  private label(id: Field): string {
    if (id === 'n') return this.i18n.t('lgc.field.n.' + this.rule());
    return this.i18n.t('lgc.field.' + id);
  }
}
