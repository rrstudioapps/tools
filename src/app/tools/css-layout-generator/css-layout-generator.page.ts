// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_OPTIONS, DIRECTIONS, FLEX_ALIGN_CONTENT, FLEX_ALIGN_ITEMS, FLEX_JUSTIFY, GRID_ALIGN_ITEMS, GRID_CONTENT, GRID_JUSTIFY_ITEMS,
  MAX_COUNT, MAX_GAP, MAX_TRACKS, WRAPS, checkItem, decodeOverrides, encodeOverrides, fieldNumber, generate, type FlexItem, type Mode, type TrackMode,
} from './css-layout-generator';
import { CLY_DICTIONARIES } from './css-layout-generator.i18n';
import { SHARE_SCHEMA } from './css-layout-generator.share';

const D = DEFAULT_OPTIONS;

@Component({
  selector: 'app-css-layout-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './css-layout-generator.page.html',
  styleUrl: './css-layout-generator.page.scss',
})
export class CssLayoutGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxCount = MAX_COUNT;
  protected readonly maxGap = MAX_GAP;
  protected readonly maxTracks = MAX_TRACKS;
  protected readonly directions = DIRECTIONS;
  protected readonly wraps = WRAPS;
  protected readonly trackModes: readonly TrackMode[] = ['auto', 'count', 'template'];
  protected readonly colsExamples = ['1fr 2fr', '200px 1fr', 'repeat(auto-fit, minmax(160px, 1fr))'];

  protected readonly mode = signal<Mode>(D.mode);
  protected readonly count = signal(D.count);
  protected readonly gap = signal(D.gap);
  protected readonly columnGap = signal(D.columnGap);
  protected readonly colsMode = signal<TrackMode>(D.cols.mode);
  protected readonly colsCount = signal(D.cols.count);
  protected readonly colsTemplate = signal(D.cols.template);
  protected readonly rowsMode = signal<TrackMode>(D.rows.mode);
  protected readonly rowsCount = signal(D.rows.count);
  protected readonly rowsTemplate = signal(D.rows.template);
  protected readonly areas = signal(D.areas);
  protected readonly justifyItems = signal(D.justifyItems);
  protected readonly alignItems = signal(D.alignItems);
  protected readonly justifyContent = signal(D.justifyContent);
  protected readonly alignContent = signal(D.alignContent);
  protected readonly direction = signal(D.direction);
  protected readonly wrap = signal(D.wrap);
  protected readonly grow = signal(D.item.grow);
  protected readonly shrink = signal(D.item.shrink);
  protected readonly basis = signal(D.item.basis);

  // eccezione per un singolo elemento Flex
  protected readonly ovIndex = signal(1);
  protected readonly ovGrow = signal(1);
  protected readonly ovShrink = signal(1);
  protected readonly ovBasis = signal('auto');
  protected readonly overrides = signal<Record<number, FlexItem>>({});
  /** Elemento scelto per l'eccezione, mai oltre quelli presenti. */
  protected readonly ovSelected = computed(() => Math.min(this.ovIndex(), this.count()));
  protected readonly ovError = computed(() => {
    const e = checkItem({ grow: this.ovGrow(), shrink: this.ovShrink(), basis: this.ovBasis() });
    return e ? this.i18n.t('cly.err.' + e) : '';
  });
  private readonly supports = isPlatformBrowser(inject(PLATFORM_ID)) && typeof CSS !== 'undefined' ? (p: string, v: string) => CSS.supports(p, v) : undefined;
  protected readonly overrideCount = computed(() => Object.keys(this.overrides()).length);

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'grid', label: 'Grid' },
    { value: 'flex', label: 'Flexbox' },
  ]);

  protected readonly justifyItemsList = GRID_JUSTIFY_ITEMS;
  protected readonly alignItemsList = computed<readonly string[]>(() => (this.mode() === 'grid' ? GRID_ALIGN_ITEMS : FLEX_ALIGN_ITEMS));
  protected readonly justifyContentList = computed<readonly string[]>(() => (this.mode() === 'grid' ? GRID_CONTENT : FLEX_JUSTIFY));
  protected readonly alignContentList = computed<readonly string[]>(() => (this.mode() === 'grid' ? GRID_CONTENT : FLEX_ALIGN_CONTENT));
  protected readonly itemNumbers = computed(() => Array.from({ length: this.count() }, (_, i) => i + 1));

  protected readonly result = computed(() =>
    generate({
      mode: this.mode(),
      count: this.count(),
      gap: this.gap(),
      columnGap: this.columnGap(),
      cols: { mode: this.colsMode(), count: this.colsCount(), template: this.colsTemplate() },
      rows: { mode: this.rowsMode(), count: this.rowsCount(), template: this.rowsTemplate() },
      areas: this.areas(),
      justifyItems: this.justifyItems(),
      alignItems: this.alignItems(),
      justifyContent: this.justifyContent(),
      alignContent: this.alignContent(),
      direction: this.direction(),
      wrap: this.wrap(),
      item: { grow: this.grow(), shrink: this.shrink(), basis: this.basis() },
      overrides: Object.fromEntries(Object.entries(this.overrides()).filter(([n]) => Number(n) <= this.count())),
    }, this.supports),
  );
  /** Ultimo risultato valido: l'anteprima non sparisce mentre si scrive un valore incompleto. */
  private last: { css: string; html: string; container: Record<string, string>; items: { label: string; extraClass: string; style: Record<string, string> }[] } | null = null;
  protected readonly view = computed(() => {
    const r = this.result();
    if (r.ok) this.last = r;
    return this.last;
  });
  protected readonly error = computed(() => {
    const r = this.result();
    return r.ok ? '' : this.i18n.t('cly.err.' + r.error, { max: this.maxCount });
  });
  protected readonly tracksError = computed(() => {
    const r = this.result();
    return !r.ok && (r.error === 'cols' || r.error === 'rows') ? this.error() : '';
  });
  protected readonly areasError = computed(() => {
    const r = this.result();
    return !r.ok && r.error.startsWith('areas') ? this.error() : '';
  });
  protected readonly itemError = computed(() => {
    const r = this.result();
    return !r.ok && (r.error === 'basis' || r.error === 'grow') ? this.error() : '';
  });
  protected readonly areasActive = computed(() => this.areas().trim() !== '');

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, count: this.count, gap: this.gap, columnGap: this.columnGap,
    colsMode: this.colsMode, colsCount: this.colsCount, colsTemplate: this.colsTemplate,
    rowsMode: this.rowsMode, rowsCount: this.rowsCount, rowsTemplate: this.rowsTemplate,
    areas: this.areas, justifyItems: this.justifyItems, alignItems: this.alignItems, justifyContent: this.justifyContent,
    alignContent: this.alignContent, direction: this.direction, wrap: this.wrap, grow: this.grow, shrink: this.shrink, basis: this.basis,
  };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), overrides: encodeOverrides(this.overrides()) });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const ov = (data as Partial<Record<string, unknown>>)['overrides'];
    if (typeof ov === 'string') this.overrides.set(decodeOverrides(ov));
    this.fixKeywords();
  }

  constructor() {
    this.i18n.register(CLY_DICTIONARIES);
  }

  /** Riporta a «normal» le parole chiave che la modalità attuale non conosce (es. «start» in Flexbox). */
  private fixKeywords(): void {
    if (!this.alignItemsList().includes(this.alignItems())) this.alignItems.set('normal');
    if (!this.justifyContentList().includes(this.justifyContent())) this.justifyContent.set('normal');
    if (!this.alignContentList().includes(this.alignContent())) this.alignContent.set('normal');
  }

  protected setMode(m: Mode): void {
    this.mode.set(m);
    this.fixKeywords();
  }

  protected num(event: Event, min: number, max: number, fallback: number, integer = true): number {
    return fieldNumber((event.target as HTMLInputElement).value, min, max, fallback, integer);
  }

  protected setOverride(): void {
    if (this.ovError()) return;
    this.overrides.update((o) => ({ ...o, [this.ovSelected()]: { grow: this.ovGrow(), shrink: this.ovShrink(), basis: this.ovBasis() } }));
  }

  protected clearOverrides(): void {
    this.overrides.set({});
  }

  protected reset(): void {
    this.mode.set(D.mode);
    this.count.set(D.count);
    this.gap.set(D.gap);
    this.columnGap.set(D.columnGap);
    this.colsMode.set(D.cols.mode);
    this.colsCount.set(D.cols.count);
    this.colsTemplate.set(D.cols.template);
    this.rowsMode.set(D.rows.mode);
    this.rowsCount.set(D.rows.count);
    this.rowsTemplate.set(D.rows.template);
    this.areas.set(D.areas);
    this.justifyItems.set(D.justifyItems);
    this.alignItems.set(D.alignItems);
    this.justifyContent.set(D.justifyContent);
    this.alignContent.set(D.alignContent);
    this.direction.set(D.direction);
    this.wrap.set(D.wrap);
    this.grow.set(D.item.grow);
    this.shrink.set(D.item.shrink);
    this.basis.set(D.item.basis);
    this.overrides.set({});
  }

  protected loadAreas(): void {
    this.areas.set('header header\nmain sidebar\nfooter footer');
  }
}
