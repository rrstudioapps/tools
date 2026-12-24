// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, PLATFORM_ID, afterNextRender, computed, inject, signal,
} from '@angular/core';
import { ActivatedRoute, type CanDeactivateFn } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, addCard, addColumn, cardCount, editCard, editColumn, emptyBoard, isDate, isOverdue, matches, moveCard, moveColumn, overLimit,
  parseBoard, parseLabels, removeCard, removeColumn, toCsv, toJson, toMarkdown, type Board, type Card, type Column,
} from './kanban-board';
import { KBN_DICTIONARIES } from './kanban-board.i18n';
import { SHARE_SCHEMA } from './kanban-board.share';

type MoveControl = 'up' | 'down' | 'column';

@Component({
  selector: 'app-kanban-board',
  imports: [ShareLink, PrivacyNote, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kanban-board.page.html',
  styleUrl: './kanban-board.page.scss',
  host: { '(window:beforeunload)': 'onUnload($event)' },
})
export class KanbanBoardPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly limits = LIMITS;
  protected readonly board = signal<Board>(emptyBoard());
  private readonly saved = signal(toJson(emptyBoard()));
  protected readonly dirty = computed(() => toJson(this.board()) !== this.saved());
  protected readonly query = signal('');
  protected readonly editing = signal<number | null>(null);
  protected readonly fileError = signal(false);
  protected readonly message = signal('');
  /** Data di oggi, solo nel browser: nell'HTML prerenderizzato non c'è. */
  private readonly today = signal('');
  private dragged: number | null = null;

  protected readonly total = computed(() => cardCount(this.board()));
  protected readonly columns = computed(() => {
    const query = this.query();
    const today = this.today();
    return this.board().columns.map((column) => ({
      column,
      name: this.columnName(column),
      over: overLimit(column),
      cards: column.cards
        .map((card, index) => ({ card, index, due: this.dueText(card, today), overdue: isOverdue(card.due, today) }))
        .filter(({ card }) => matches(card, query)),
    }));
  });
  protected readonly found = computed(() => this.columns().reduce((s, c) => s + c.cards.length, 0));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ board: toJson(this.board()) });
  protected restoreShared(data: ShareData): void {
    const board = typeof data['board'] === 'string' ? parseBoard(data['board']) : null;
    if (board && !this.dirty()) this.board.set(board);
  }

  constructor() {
    this.i18n.register(KBN_DICTIONARIES);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const now = new Date();
      const two = (v: number) => String(v).padStart(2, '0');
      this.today.set(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`);
    });
    // beforeunload non scatta quando si cambia pagina dentro il sito: lì chiede conferma la rotta
    const config = inject(ActivatedRoute, { optional: true })?.routeConfig;
    if (config && this.browser) {
      const previous = config.canDeactivate;
      const guard: CanDeactivateFn<unknown> = () => this.confirmLoss();
      config.canDeactivate = [...(previous ?? []), guard];
      destroyRef.onDestroy(() => (config.canDeactivate = previous));
    }
  }

  private confirmLoss(): boolean {
    return !this.dirty() || window.confirm(this.i18n.t('kbn.confirm'));
  }

  protected onUnload(e: Event): void {
    if (this.dirty()) e.preventDefault();
  }

  protected columnName(c: Column): string {
    return c.name.trim() || this.i18n.t('kbn.col.' + (c.preset ?? 'other'));
  }

  private dueText(card: Card, today: string): string {
    if (!card.due) return '';
    const [y, m, d] = card.due.split('-');
    const date = this.i18n.lang() === 'it' ? `${d}/${m}/${y}` : card.due;
    return this.i18n.t(isOverdue(card.due, today) ? 'kbn.overdue' : 'kbn.due', { date });
  }

  // --- colonne ---
  protected addColumn(): void {
    this.board.update((b) => addColumn(b, ''));
  }

  protected renameColumn(id: number, name: string): void {
    this.board.update((b) => editColumn(b, id, { name: name.trim() }));
  }

  protected setLimit(id: number, input: HTMLInputElement): void {
    const value = Math.floor(Number(input.value));
    const limit = Number.isFinite(value) ? Math.min(LIMITS.wip, Math.max(0, value)) : 0;
    input.value = String(limit);
    this.board.update((b) => editColumn(b, id, { limit }));
  }

  protected shiftColumn(id: number, delta: -1 | 1): void {
    this.board.update((b) => moveColumn(b, id, delta));
  }

  protected removeColumn(c: Column): void {
    if (c.cards.length && !window.confirm(this.i18n.t('kbn.col.remove.confirm', { name: this.columnName(c), n: c.cards.length }))) return;
    this.board.update((b) => removeColumn(b, c.id));
  }

  // --- schede ---
  protected addCard(event: Event, columnId: number, input: HTMLInputElement): void {
    event.preventDefault();
    const next = addCard(this.board(), columnId, input.value);
    if (next === this.board()) return;
    this.board.set(next);
    input.value = '';
  }

  protected toggleEdit(id: number): void {
    this.editing.update((current) => (current === id ? null : id));
  }

  protected setTitle(card: Card, input: HTMLInputElement): void {
    const title = input.value.trim();
    if (title) this.board.update((b) => editCard(b, card.id, { title }));
    else input.value = card.title;
  }

  protected setNotes(id: number, notes: string): void {
    this.board.update((b) => editCard(b, id, { notes }));
  }

  protected setLabels(id: number, input: HTMLInputElement): void {
    const labels = parseLabels(input.value);
    input.value = labels.join(', ');
    this.board.update((b) => editCard(b, id, { labels }));
  }

  protected setDue(id: number, due: string): void {
    this.board.update((b) => editCard(b, id, { due: isDate(due) ? due : '' }));
  }

  protected deleteCard(card: Card): void {
    if (!window.confirm(this.i18n.t('kbn.card.delete.confirm', { name: card.title }))) return;
    this.board.update((b) => removeCard(b, card.id));
    this.editing.set(null);
  }

  private move(id: number, columnId: number, before: number | null): void {
    this.board.update((b) => moveCard(b, id, columnId, before));
    const column = this.board().columns.find((c) => c.id === columnId);
    const index = column?.cards.findIndex((c) => c.id === id) ?? -1;
    if (column && index >= 0) {
      this.message.set(this.i18n.t('kbn.moved', { card: column.cards[index].title, column: this.columnName(column), n: index + 1 }));
    }
  }

  /** La scheda ridisegnata perde il fuoco: lo si rimette sul comando appena usato. */
  private refocus(id: number, control: MoveControl): void {
    afterNextRender(
      () => {
        const card = this.host.nativeElement.querySelector(`[data-card="${id}"]`);
        const button = card?.querySelector<HTMLButtonElement>(`[data-move="${control}"]`);
        (button && !button.disabled ? button : card?.querySelector<HTMLElement>('[data-move="column"]'))?.focus();
      },
      { injector: this.injector },
    );
  }

  protected moveStep(column: Column, card: Card, delta: -1 | 1): void {
    const index = column.cards.findIndex((c) => c.id === card.id);
    if (index + delta < 0 || index + delta >= column.cards.length) return;
    const before = delta < 0 ? column.cards[index - 1] : column.cards[index + 2];
    this.move(card.id, column.id, before?.id ?? null);
    this.refocus(card.id, delta < 0 ? 'up' : 'down');
  }

  protected moveToColumn(card: Card, value: string): void {
    this.move(card.id, Number(value), null);
    this.refocus(card.id, 'column');
  }

  protected dragStart(event: DragEvent, id: number): void {
    this.dragged = id;
    event.dataTransfer?.setData('text/plain', String(id));
  }

  protected dragOver(event: DragEvent): void {
    if (this.dragged !== null) event.preventDefault();
  }

  protected drop(event: DragEvent, columnId: number, before: number | null): void {
    if (this.dragged === null) return;
    event.preventDefault();
    event.stopPropagation();
    this.move(this.dragged, columnId, before);
    this.dragged = null;
  }

  protected dragEnd(): void {
    this.dragged = null;
  }

  // --- bacheca e file ---
  private load(board: Board, saved: Board): void {
    this.board.set(board);
    this.saved.set(toJson(saved));
    this.editing.set(null);
    this.query.set('');
    this.message.set('');
    this.fileError.set(false);
  }

  protected newBoard(): void {
    if (this.confirmLoss()) this.load(emptyBoard(), emptyBoard());
  }

  protected example(): void {
    if (!this.confirmLoss()) return;
    const t = (key: string) => this.i18n.t('kbn.ex.' + key);
    let board: Board = { ...emptyBoard(), title: t('title') };
    for (const [column, key] of [[1, '1'], [1, '2'], [1, '3'], [2, '4'], [3, '5']] as const) board = addCard(board, column, t(key));
    const [first, second] = board.columns[0].cards;
    board = editCard(board, first.id, { labels: [t('label.1')], due: '2030-03-15' });
    board = editCard(board, second.id, { labels: [t('label.2')] });
    board = editColumn(board, 2, { limit: 2 });
    this.load(board, emptyBoard());
  }

  protected async open(file: File): Promise<void> {
    const board = file.size > LIMITS.file ? null : parseBoard(await file.text());
    if (!board) {
      this.fileError.set(true);
      return;
    }
    if (this.confirmLoss()) this.load(board, board);
  }

  private download(content: string, extension: string, type: string): void {
    saveBytes(new TextEncoder().encode(content), `${this.i18n.t('kbn.file')}.${extension}`, type);
  }

  protected save(): void {
    const json = toJson(this.board());
    this.download(json, 'json', 'application/json');
    this.saved.set(json);
  }

  private names(): string[] {
    return this.board().columns.map((c) => this.columnName(c));
  }

  protected downloadCsv(): void {
    const header = ['column', 'title', 'notes', 'labels', 'due'].map((k) => this.i18n.t('kbn.csv.' + k));
    // il BOM fa riconoscere gli accenti ai fogli di calcolo
    this.download('\uFEFF' + toCsv(this.board(), this.names(), header), 'csv', 'text/csv');
  }

  protected downloadMarkdown(): void {
    const title = this.board().title.trim() || this.i18n.t('kbn.default.title');
    this.download(toMarkdown(this.board(), this.names(), title), 'md', 'text/markdown');
  }

  protected setBoardTitle(title: string): void {
    this.board.update((b) => ({ ...b, title }));
  }
}
