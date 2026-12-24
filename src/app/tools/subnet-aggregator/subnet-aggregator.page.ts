// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { groupDigits } from '../subnet-calculator/subnet';
import { SHARE_MAX, SHARE_SCHEMA } from './subnet-aggregator.share';
import { SUBNET_AGGREGATOR_DICTIONARIES } from './subnet-aggregator.i18n';
import { MAX_ENTRIES, aggregate, findOverlaps, membership, parseEntry, parseList, rangeText, touching } from './subnet-aggregator';

type Format = 'cidr' | 'range';

/** Righe mostrate a schermo per ogni famiglia: copia e scarica le danno tutte. */
const SHOWN = 500;
const SHOWN_BAD = 20;

@Component({
  selector: 'app-subnet-aggregator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subnet-aggregator.page.html',
  styleUrl: './subnet-aggregator.page.scss',
})
export class SubnetAggregatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly include = signal('');
  protected readonly exclude = signal('');
  protected readonly query = signal('');
  protected readonly format = signal<Format>('cidr');
  protected readonly formats = computed<SegmentOption<Format>[]>(() => [
    { value: 'cidr', label: this.i18n.t('sag.format.cidr') },
    { value: 'range', label: this.i18n.t('sag.format.range') },
  ]);

  private readonly inc = computed(() => parseList(this.include()));
  private readonly exc = computed(() => parseList(this.exclude()));
  protected readonly tooBig = computed(() => this.inc().tooBig || this.exc().tooBig);
  protected readonly maxEntries = MAX_ENTRIES;
  protected readonly badLines = computed(() => [
    ...this.inc().bad.map((b) => ({ ...b, list: 'sag.include' })),
    ...this.exc().bad.map((b) => ({ ...b, list: 'sag.exclude' })),
  ]);
  protected readonly badShown = computed(() => this.badLines().slice(0, SHOWN_BAD));
  protected readonly incInvalid = computed(() => this.inc().tooBig || this.inc().bad.length > 0);
  protected readonly excInvalid = computed(() => this.exc().tooBig || this.exc().bad.length > 0);
  protected readonly hostBits = computed(() => [...this.inc().entries, ...this.exc().entries].filter((e) => e.hostBits).length);

  /** Con anche una sola voce errata non si dà un risultato: un'esclusione ignorata sarebbe pericolosa. */
  private readonly aggregation = computed(() =>
    this.incInvalid() || this.excInvalid() || this.inc().entries.length === 0 ? null : aggregate(this.inc().entries, this.exc().entries),
  );
  protected readonly tooMany = computed(() => this.aggregation()?.tooMany ?? false);
  protected readonly done = computed(() => {
    const a = this.aggregation();
    return a !== null && !a.tooMany;
  });

  protected readonly families = computed(() =>
    (this.aggregation()?.families ?? []).map((f) => {
      const rows = this.format() === 'cidr' ? f.cidrs : f.ranges.map((r) => rangeText(f.version, r));
      return {
        version: f.version,
        rows,
        text: rows.slice(0, SHOWN).join('\n'),
        hidden: Math.max(0, rows.length - SHOWN),
        count: this.num(String(rows.length)),
        addresses: this.num(f.addresses.toString()),
        removed: f.removed > 0n ? this.num(f.removed.toString()) : '',
      };
    }),
  );
  protected readonly output = computed(() => this.families().flatMap((f) => f.rows).join('\n'));
  protected readonly entryCount = computed(() => this.num(String(this.inc().entries.length)));

  protected readonly overlaps = computed(() => {
    const o = findOverlaps(this.inc().entries);
    return { count: o.count, list: o.list, hidden: o.count - o.list.length };
  });

  private readonly parsedQuery = computed(() => (this.query().trim() === '' ? null : parseEntry(this.query())));
  protected readonly queryInvalid = computed(() => this.query().trim() !== '' && this.parsedQuery() === null);
  protected readonly answer = computed(() => {
    const q = this.parsedQuery();
    const a = this.aggregation();
    if (!q || !a || a.tooMany) return null;
    const hits = touching(this.inc().entries, q);
    const out = touching(this.exc().entries, q);
    const describe = (list: typeof hits) => list.slice(0, 10).map((e) => `${e.text} (${this.i18n.t('sag.line', { n: e.line })})`).join(', ');
    return { state: membership(a.families, q), hits: describe(hits), excluded: describe(out) };
  });

  // --- stato condiviso ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly tooLongToShare = computed(() => this.include().length > SHARE_MAX || this.exclude().length > SHARE_MAX);
  protected readonly shareState = (): ShareData => {
    const fits = !this.tooLongToShare();
    return { include: fits ? this.include() : '', exclude: fits ? this.exclude() : '', query: this.query().slice(0, 100), format: this.format() };
  };
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['include'] === 'string') this.include.set(s['include']);
    if (typeof s['exclude'] === 'string') this.exclude.set(s['exclude']);
    if (typeof s['query'] === 'string') this.query.set(s['query']);
    if (s['format'] === 'cidr' || s['format'] === 'range') this.format.set(s['format']);
  }

  constructor() {
    this.i18n.register(SUBNET_AGGREGATOR_DICTIONARIES);
  }

  protected example(): void {
    this.include.set('192.168.0.0/24\n192.168.1.0/24\n192.168.1.128/25\n10.0.0.1 - 10.0.0.6\n2001:db8::/33\n2001:db8:8000::/33');
    this.exclude.set('192.168.0.10');
    this.query.set('192.168.1.20');
  }

  protected clear(): void {
    this.include.set('');
    this.exclude.set('');
    this.query.set('');
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output() + '\n'), this.i18n.t('sag.file'), 'text/plain;charset=utf-8');
  }

  private num(digits: string): string {
    return groupDigits(digits, this.i18n.lang() === 'it' ? '.' : ',');
  }
}
