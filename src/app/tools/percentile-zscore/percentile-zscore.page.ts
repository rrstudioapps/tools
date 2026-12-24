// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { PLOT_H, PLOT_W, curve, fieldsFor, show, solve, type Dist, type Field, type Mode, type Tail } from './percentile-zscore';
import { PZS_DICTIONARIES } from './percentile-zscore.i18n';
import { SHARE_SCHEMA } from './percentile-zscore.share';

const MODES: Mode[] = ['value', 'percentile', 'between', 'critical', 'ci'];

@Component({
  selector: 'app-percentile-zscore',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './percentile-zscore.page.html',
  styleUrl: './percentile-zscore.page.scss',
})
export class PercentileZscorePage {
  protected readonly i18n = inject(I18nService);

  protected readonly viewBox = `0 0 ${PLOT_W} ${PLOT_H}`;
  protected readonly width = PLOT_W;
  protected readonly baseline = PLOT_H - 24;

  protected readonly mode = signal<Mode>('value');
  protected readonly dist = signal<Dist>('normal');
  protected readonly tail = signal<Tail>('two');
  protected readonly values: Record<Field, WritableSignal<string>> = {
    mean: signal('100'),
    sd: signal('15'),
    df: signal('10'),
    x: signal('130'),
    t: signal('2'),
    p: signal('90'),
    a: signal('85'),
    b: signal('115'),
    ta: signal('-2'),
    tb: signal('2'),
    alpha: signal('0.05'),
    n: signal('25'),
    level: signal('95'),
  };

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((m) => ({ value: m, label: this.i18n.t('pzs.mode.' + m) })));
  protected readonly dists = computed<SegmentOption<Dist>[]>(() =>
    (['normal', 't'] as const).map((d) => ({ value: d, label: this.i18n.t('pzs.dist.' + d) })),
  );
  protected readonly tails = computed<SegmentOption<Tail>[]>(() =>
    (['two', 'left', 'right'] as const).map((v) => ({ value: v, label: this.i18n.t('pzs.tail.' + v) })),
  );

  protected readonly fields = computed(() =>
    fieldsFor(this.mode(), this.dist()).map((id) => ({ id, label: this.label(id) })),
  );

  private readonly outcome = computed(() => {
    const lang = this.i18n.lang();
    // i predefiniti col punto (0.05) valgono anche in italiano: parseDecimal lo legge come decimale
    const parsed = Object.fromEntries(fieldsFor(this.mode(), this.dist()).map((id) => [id, parseDecimal(this.values[id](), lang)]));
    return solve(this.mode(), this.dist(), this.tail(), parsed);
  });

  protected readonly invalid = computed<Field | null>(() => {
    const o = this.outcome();
    return o.ok ? null : o.field;
  });

  protected readonly error = computed(() => {
    const o = this.outcome();
    return o.ok ? '' : this.i18n.t('pzs.err.' + o.error, { f: this.label(o.field) });
  });

  protected readonly rows = computed(() => {
    const o = this.outcome();
    if (!o.ok) return [];
    const lang = this.i18n.lang();
    return o.solution.rows.map((r) => ({
      key: r.key,
      label: this.i18n.t('pzs.r.' + r.key),
      value: r.prob ? `${show(r.value, lang, 7)} (${show(r.value * 100, lang, 4)}%)` : show(r.value, lang, r.key === 'percentile' ? 4 : 6),
    }));
  });

  protected readonly copyText = computed(() => this.rows().map((r) => `${r.label}: ${r.value}`).join('\n'));

  protected readonly graph = computed(() => {
    const o = this.outcome();
    if (!o.ok) return null;
    const lang = this.i18n.lang();
    const c = curve(this.dist(), o.solution);
    // con una scala piccola servono più decimali perché le tacche restino distinte
    const digits = Math.min(10, Math.max(2, Math.ceil(-Math.log10(o.solution.scale)) + 1));
    return { ...c, ticks: c.ticks.map((t) => ({ pos: t.pos, label: show(t.value, lang, digits) })) };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, dist: this.dist, tail: this.tail, ...this.values };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(PZS_DICTIONARIES);
  }

  private label(id: Field): string {
    return this.i18n.t('pzs.field.' + id);
  }
}
