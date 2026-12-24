// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_INPUT, MAX_SELECTORS, analyzeList, formatSpec, rank, type Part, type Spec } from './css-specificity';
import { CSY_DICTIONARIES } from './css-specificity.i18n';
import { SHARE_SCHEMA } from './css-specificity.share';

type Order = 'spec' | 'input';

const SAMPLE = `nav ul li a:hover
#menu .item a
:is(header, #top) a
:where(#menu) a.active
li:nth-child(2 of .item) > a`;

@Component({
  selector: 'app-css-specificity',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './css-specificity.page.html',
  styleUrl: './css-specificity.page.scss',
})
export class CssSpecificityPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;
  protected readonly maxSelectors = MAX_SELECTORS;

  protected readonly text = signal(SAMPLE);
  protected readonly order = signal<Order>('spec');
  protected readonly orders = computed<SegmentOption<Order>[]>(() => [
    { value: 'spec', label: this.i18n.t('csy.order.spec') },
    { value: 'input', label: this.i18n.t('csy.order.input') },
  ]);

  protected readonly analysis = computed(() => analyzeList(this.text()));
  protected readonly ranked = computed(() => rank(this.analysis().items, this.order()));
  protected readonly errors = computed(() =>
    this.analysis().items.flatMap((a, i) => (a.ok ? [] : [{ n: i + 1, selector: a.selector, error: a.error, pos: a.pos }])),
  );

  protected readonly copyText = computed(() => this.ranked().map((r) => `${formatSpec(r.spec)}  ${r.selector}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { text: this.text, order: this.order };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CSY_DICTIONARIES);
  }

  protected format(s: Spec): string {
    return formatSpec(s);
  }

  protected explain(p: Part): string {
    const note = this.i18n.t('csy.kind.' + p.kind);
    return p.best === undefined ? note : `${note} ${this.i18n.t('csy.best', { s: p.best })}`;
  }
}
