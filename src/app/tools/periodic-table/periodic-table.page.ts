// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { BLOCKS, CATEGORY_IDS, ELEMENTS, neighbor, position, search, type Block, type Category, type Direction, type Element } from './periodic-table';
import { SHARE_SCHEMA } from './periodic-table.share';
import { PTB_DICTIONARIES } from './periodic-table.i18n';

const KEYS: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

@Component({
  selector: 'app-periodic-table',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './periodic-table.page.html',
  styleUrl: './periodic-table.page.scss',
})
export class PeriodicTablePage {
  protected readonly i18n = inject(I18nService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly blocks = BLOCKS;
  protected readonly categories = CATEGORY_IDS;
  protected readonly cells = ELEMENTS.map((e) => ({ e, ...position(e) }));

  protected readonly query = signal('');
  protected readonly block = signal<Block | ''>('');
  protected readonly category = signal<Category | ''>('');
  protected readonly selected = signal(1);

  protected readonly filtered = computed(() => !!(this.query().trim() || this.block() || this.category()));
  protected readonly matches = computed(() => search({ query: this.query(), block: this.block(), category: this.category() }));
  protected readonly matchSet = computed(() => new Set(this.matches().map((e) => e.z)));
  protected readonly element = computed(() => ELEMENTS[this.selected() - 1]);
  protected readonly details = computed(() => {
    const e = this.element();
    const t = (k: string) => this.i18n.t(k);
    const rows: [string, string][] = [
      ['ptb.z', String(e.z)],
      [e.radioactive ? 'ptb.massNumber' : 'ptb.mass', this.massOf(e)],
      ['ptb.group', e.group === null ? t('ptb.none') : String(e.group)],
      ['ptb.period', String(e.period)],
      ['ptb.block', e.block],
      ['ptb.category', t('ptb.cat.' + e.category)],
      ['ptb.config', e.config],
      ['ptb.chi', e.electronegativity === null ? t('ptb.none') : this.num(e.electronegativity)],
      ['ptb.discovery', this.discovery(e)],
    ];
    return rows.map(([key, value]) => ({ key, value }));
  });
  protected readonly detailText = computed(() =>
    [`${this.name(this.element())} (${this.element().symbol})`, ...this.details().map((d) => `${this.i18n.t(d.key)}: ${d.value}`)].join('\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    query: this.query().slice(0, 40),
    block: this.block(),
    category: this.category(),
    z: this.selected(),
  });

  constructor() {
    this.i18n.register(PTB_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{ query: string; block: Block | ''; category: Category | ''; z: number }>;
    if (s.query !== undefined) this.query.set(s.query);
    if (s.block !== undefined) this.block.set(s.block);
    if (s.category !== undefined) this.category.set(s.category);
    if (s.z) this.selected.set(s.z);
  }

  protected name(e: Element): string {
    return this.i18n.lang() === 'it' ? e.it : e.en;
  }

  private num(n: number): string {
    return n.toLocaleString(this.i18n.locale(), { minimumFractionDigits: 2 });
  }

  /** La massa è scritta nei dati con il punto e le cifre significative: si cambia solo il separatore. */
  protected massOf(e: Element): string {
    return this.i18n.lang() === 'it' ? e.massText.replace('.', ',') : e.massText;
  }

  private discovery(e: Element): string {
    if (e.year === null) return this.i18n.t('ptb.none');
    if (e.year === 'ancient') return this.i18n.t('ptb.ancient');
    const who = this.i18n.lang() === 'it' ? e.discoverer : e.discoverer.replace(' e altri', ' and others').replace(/\be\b/g, 'and');
    return `${e.year}, ${who}`;
  }

  /** La ricerca porta subito il dettaglio sul primo risultato. */
  protected setQuery(value: string): void {
    this.query.set(value);
    this.followMatches();
  }

  protected setBlock(value: string): void {
    this.block.set(value as Block | '');
    this.followMatches();
  }

  protected setCategory(value: string): void {
    this.category.set(value as Category | '');
    this.followMatches();
  }

  private followMatches(): void {
    const first = this.matches()[0];
    if (this.filtered() && first && !this.matchSet().has(this.selected())) this.selected.set(first.z);
  }

  protected reset(): void {
    this.query.set('');
    this.block.set('');
    this.category.set('');
  }

  protected onKey(event: KeyboardEvent, z: number): void {
    const dir = KEYS[event.key];
    if (!dir || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const next = neighbor(z, dir);
    this.selected.set(next);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-z="${next}"]`)?.focus();
  }
}
