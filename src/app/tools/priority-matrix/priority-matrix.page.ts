// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import {
  IMPACTS, MAX_ITEMS, MAX_TITLE, MODES, QUADRANTS, UNSORTED, addCards, cleanTitle, matrixMarkdown, matrixSvg, moveCard,
  nextId, rankRice, shiftCard, splitTitles, tableMarkdown, tableSvg, toCsv, type Card, type Mode, type Quadrant, type RiceItem,
} from './priority-matrix';
import { PRM_DICTIONARIES } from './priority-matrix.i18n';
import { SHARE_SCHEMA, packCards, packRice, unpackCards, unpackRice } from './priority-matrix.share';

@Component({
  selector: 'app-priority-matrix',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './priority-matrix.page.html',
  styleUrl: './priority-matrix.page.scss',
})
export class PriorityMatrixPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly injector = inject(Injector);

  protected readonly maxItems = MAX_ITEMS;
  protected readonly maxTitle = MAX_TITLE;
  protected readonly impacts = IMPACTS;
  protected readonly quadrants = QUADRANTS;
  protected readonly unsorted = UNSORTED;

  protected readonly mode = signal<Mode>('eisenhower');
  protected readonly draft = signal('');
  protected readonly target = signal<Quadrant>(0);
  private readonly eisenhower = signal<Card[]>([]);
  private readonly effort = signal<Card[]>([]);
  protected readonly rice = signal<RiceItem[]>([]);
  protected readonly dragging = signal<number | null>(null);
  protected readonly message = signal('');
  protected readonly pngFailed = signal(false);

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    MODES.map((m) => ({ value: m, label: this.i18n.t('prm.mode.' + m) })),
  );
  protected readonly names = computed(() =>
    QUADRANTS.map((q) => this.i18n.t(q === UNSORTED ? 'prm.unsorted' : `prm.${this.mode() === 'effort' ? 'ef' : 'ei'}.${q}`)),
  );
  protected readonly cards = computed(() => (this.mode() === 'effort' ? this.effort() : this.eisenhower()));
  protected readonly columns = computed(() => QUADRANTS.map((q) => ({ q, cards: this.cards().filter((c) => c.q === q) })));
  protected readonly full = computed(() =>
    (this.mode() === 'rice' ? this.rice().length : this.cards().length) >= MAX_ITEMS,
  );
  protected readonly count = computed(() => (this.mode() === 'rice' ? this.rice().length : this.cards().length));

  /** Classifica: ordine per punteggio, mostrata a parte per non spostare le righe mentre si scrive. */
  protected readonly ranked = computed(() => {
    const lang = this.i18n.lang();
    return rankRice(this.rice(), (t) => parseDecimal(t, lang)).map((r) => ({
      ...r,
      scoreText: r.score === null ? '' : formatNumber(r.score, lang, 2),
    }));
  });
  private readonly rowsById = computed(() => new Map(this.ranked().map((r) => [r.id, r])));

  /** Righe della classifica per le esportazioni (la prima è l'intestazione). */
  private readonly table = computed(() => {
    const lang = this.i18n.lang();
    const head = ['prm.rank', 'prm.name', 'prm.reach', 'prm.impact', 'prm.confidence', 'prm.effort', 'prm.score'].map((k) => this.i18n.t(k));
    return [
      head,
      ...this.ranked().map((r) => [
        r.rank === null ? '' : String(r.rank), r.title, r.reach, formatNumber(r.impact, lang), r.confidence, r.effort, r.scoreText,
      ]),
    ];
  });

  protected readonly markdown = computed(() => {
    const title = this.i18n.t('prm.mode.' + this.mode());
    return this.mode() === 'rice' ? tableMarkdown(title, this.table()) : matrixMarkdown(title, this.cards(), this.names());
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    eisenhower: packCards(this.eisenhower()),
    effort: packCards(this.effort()),
    rice: packRice(this.rice()),
  });
  protected restoreShared(data: ShareData): void {
    if (MODES.includes(data['mode'] as Mode)) this.mode.set(data['mode'] as Mode);
    if (Array.isArray(data['eisenhower'])) this.eisenhower.set(unpackCards(data['eisenhower']));
    if (Array.isArray(data['effort'])) this.effort.set(unpackCards(data['effort']));
    if (Array.isArray(data['rice'])) this.rice.set(unpackRice(data['rice']));
  }

  constructor() {
    this.i18n.register(PRM_DICTIONARIES);
  }

  protected row(id: number) {
    return this.rowsById().get(id)!;
  }

  private setCards(list: Card[]): void {
    (this.mode() === 'effort' ? this.effort : this.eisenhower).set(list);
  }

  protected add(event?: Event): void {
    event?.preventDefault();
    const titles = splitTitles(this.draft());
    if (!titles.length || this.full()) return;
    if (this.mode() === 'rice') {
      let id = nextId(this.rice());
      const rows = titles.slice(0, MAX_ITEMS - this.rice().length)
        .map((title) => ({ id: id++, title, reach: '', impact: 1, confidence: '100', effort: '' }));
      this.rice.update((l) => [...l, ...rows]);
    } else this.setCards(addCards(this.cards(), titles, this.target()));
    this.draft.set('');
    this.message.set('');
  }

  protected move(id: number, q: number | string, beforeId?: number): void {
    const to = Number(q) as Quadrant;
    const card = this.cards().find((c) => c.id === id);
    if (!card) return;
    this.setCards(moveCard(this.cards(), id, to, beforeId));
    this.message.set(this.i18n.t('prm.moved', { name: card.title, where: this.names()[to] }));
    this.focus(`prm-move-${id}`);
  }

  protected shift(id: number, dir: -1 | 1): void {
    this.setCards(shiftCard(this.cards(), id, dir));
    this.focus(dir < 0 ? `prm-up-${id}` : `prm-down-${id}`, `prm-move-${id}`);
  }

  /** La voce spostata viene ridisegnata: senza questo, da tastiera il fuoco si perderebbe. */
  private focus(id: string, fallback?: string): void {
    if (!this.isBrowser) return;
    afterNextRender(() => {
      const el = document.getElementById(id) as HTMLButtonElement | null;
      (el && !el.disabled ? el : document.getElementById(fallback ?? id))?.focus();
    }, { injector: this.injector });
  }

  protected remove(id: number): void {
    if (this.mode() === 'rice') this.rice.update((l) => l.filter((r) => r.id !== id));
    else this.setCards(this.cards().filter((c) => c.id !== id));
  }

  protected setTarget(value: string): void {
    this.target.set(Number(value) as Quadrant);
  }

  protected rename(id: number, field: HTMLInputElement): void {
    const title = cleanTitle(field.value);
    // un nome vuoto non si accetta: nel campo torna quello di prima
    if (title) this.rice.update((l) => l.map((r) => (r.id === id ? { ...r, title } : r)));
    else field.value = this.row(id).title;
  }

  protected setRice(id: number, key: 'reach' | 'confidence' | 'effort' | 'impact', value: string): void {
    this.rice.update((l) => l.map((r) => (r.id === id ? { ...r, [key]: key === 'impact' ? Number(value) : value.slice(0, 20) } : r)));
  }

  protected fmt(n: number): string {
    return formatNumber(n, this.i18n.lang());
  }

  protected dragStart(event: DragEvent, id: number): void {
    this.dragging.set(id);
    event.dataTransfer?.setData('text/plain', String(id));
  }

  protected dragOver(event: DragEvent): void {
    // solo il trascinamento di una voce nostra: file e testo da fuori restano al browser
    if (this.dragging() !== null) event.preventDefault();
  }

  protected drop(event: DragEvent, q: Quadrant, beforeId?: number): void {
    const id = this.dragging();
    if (id === null) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragging.set(null);
    this.move(id, q, beforeId);
  }

  protected example(): void {
    const items = this.i18n.t('prm.example').split('|');
    if (this.mode() === 'rice') {
      const data: [string, number, string, string][] = [['500', 2, '80', '2'], ['2000', 1, '50', '4'], ['300', 3, '100', '1'], ['1000', 0.5, '80', '1']];
      this.rice.set(data.map(([reach, impact, confidence, effort], i) => ({ id: i + 1, title: items[i], reach, impact, confidence, effort })));
    } else {
      this.setCards(items.map((title, i) => ({ id: i + 1, title, q: (i % 4) as Quadrant })));
    }
    this.message.set('');
  }

  protected clear(): void {
    this.draft.set('');
    if (this.mode() === 'rice') this.rice.set([]);
    else this.setCards([]);
    this.message.set('');
    this.pngFailed.set(false);
  }

  private fileName(ext: string): string {
    return `${this.i18n.t('prm.file')}-${this.i18n.t('prm.file.' + this.mode())}.${ext}`;
  }

  protected downloadCsv(): void {
    if (!this.isBrowser) return;
    const rows = this.mode() === 'rice'
      ? this.table()
      : [[this.i18n.t('prm.name'), this.i18n.t('prm.quadrant')], ...this.columns().flatMap((c) => c.cards.map((x) => [x.title, this.names()[c.q]]))];
    // con la virgola decimale il separatore di colonna è il punto e virgola; il BOM serve ai fogli di calcolo
    const csv = '\ufeff' + toCsv(rows, this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode(csv), this.fileName('csv'), 'text/csv;charset=utf-8');
  }

  protected async downloadPng(): Promise<void> {
    if (!this.isBrowser || !this.count()) return;
    const title = this.i18n.t('prm.mode.' + this.mode());
    const d = this.mode() === 'rice' ? tableSvg(title, this.table()) : matrixSvg(title, this.cards(), this.names());
    const name = this.fileName('png');
    // il canvas ha limiti di altezza: le matrici lunghissime si disegnano a scala 1
    const scale = d.height > 4000 ? 1 : 2;
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(d.svg, { width: d.width * scale, height: d.height * scale }, 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }
}
