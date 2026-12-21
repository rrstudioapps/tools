// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { formatBytes } from '../../shared/text-stats';
import { LoadedPdf, downloadPdf } from '../pdf-common/pdf-file';
import { PdfSource } from '../pdf-common/pdf-source';
import { Bookmark, MAX_BOOKMARKS, MAX_TITLE, moveBranch, readBookmarks, removeItem, shiftBranch, validateBookmarks, writeBookmarks } from './pdf-bookmarks';
import { PDF_BOOKMARKS_DICTIONARIES } from './pdf-bookmarks.i18n';

interface Row extends Bookmark {
  id: number;
}

@Component({
  selector: 'app-pdf-bookmarks',
  imports: [Icon, PrivacyNote, PdfSource],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-bookmarks.page.html',
  styleUrl: './pdf-bookmarks.page.scss',
})
export class PdfBookmarksPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxTitle = MAX_TITLE;
  protected readonly pdf = signal<LoadedPdf | null>(null);
  protected readonly rows = signal<Row[]>([]);
  /** Indice esistente nel file: ha voci, quante ne abbiamo saltate perché non supportate. */
  protected readonly existing = signal({ has: false, count: 0, skipped: 0 });
  protected readonly newTitle = signal('');
  protected readonly newPage = signal(1);
  protected readonly newLevel = signal(0);
  protected readonly addError = signal<'title' | 'page' | 'count' | ''>('');
  protected readonly confirm = signal(false);
  protected readonly busy = signal(false);
  protected readonly done = signal('');
  protected readonly failed = signal(false);
  private nextId = 1;

  /** Primo errore della lista, per segnalarlo sulla riga giusta. */
  protected readonly listError = computed(() => {
    const p = this.pdf();
    return p ? validateBookmarks(this.rows(), p.pages) : null;
  });
  /** Livelli selezionabili per la nuova voce: al massimo uno sotto l'ultima. */
  protected readonly levelOptions = computed(() => {
    const r = this.rows();
    const max = r.length ? Math.min(r[r.length - 1].level + 1, 7) : 0;
    return Array.from({ length: max + 1 }, (_, i) => i);
  });
  /** Nel file ci sono voci che non sappiamo ricopiare: salvando andrebbero perse, serve una conferma esplicita. */
  protected readonly needsConfirm = computed(() => this.existing().skipped > 0);
  protected readonly canSave = computed(
    () => !!this.pdf() && !this.busy() && !this.listError() && (this.rows().length > 0 || this.existing().has) && (!this.needsConfirm() || this.confirm()),
  );

  constructor() {
    this.i18n.register(PDF_BOOKMARKS_DICTIONARIES);
  }

  private toRows(items: Bookmark[]): Row[] {
    return items.map((b) => ({ ...b, id: this.nextId++ }));
  }

  private setRows(items: Row[]): void {
    this.done.set('');
    this.failed.set(false);
    this.rows.set(items);
    if (this.newLevel() >= this.levelOptions().length) this.newLevel.set(this.levelOptions().length - 1);
  }

  protected async onLoaded(p: LoadedPdf): Promise<void> {
    this.done.set('');
    this.failed.set(false);
    this.addError.set('');
    this.confirm.set(false);
    try {
      const info = await readBookmarks(p.bytes);
      this.pdf.set(p);
      this.existing.set({ has: info.hasOutline, count: info.items.length, skipped: info.skipped });
      // all'apertura la lista parte con i segnalibri già presenti, che l'utente può togliere
      this.rows.set(this.toRows(info.items));
      this.newPage.set(1);
      this.newTitle.set('');
      this.newLevel.set(0);
    } catch {
      this.pdf.set(null);
      this.failed.set(true);
    }
  }

  protected onCleared(): void {
    this.pdf.set(null);
    this.rows.set([]);
  }

  protected async importExisting(): Promise<void> {
    const p = this.pdf();
    if (!p) return;
    try {
      const info = await readBookmarks(p.bytes);
      this.setRows(this.toRows(info.items));
    } catch {
      this.failed.set(true);
    }
  }

  protected setTitle(i: number, e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.setRows(this.rows().map((r, k) => (k === i ? { ...r, title: value } : r)));
  }

  protected setPage(i: number, e: Event): void {
    const value = Number((e.target as HTMLInputElement).value);
    this.setRows(this.rows().map((r, k) => (k === i ? { ...r, page: Math.trunc(value) || 0 } : r)));
  }

  protected move(i: number, dir: -1 | 1): void {
    this.setRows(moveBranch(this.rows(), i, dir));
  }

  protected shift(i: number, delta: -1 | 1): void {
    this.setRows(shiftBranch(this.rows(), i, delta));
  }

  protected remove(i: number): void {
    this.setRows(removeItem(this.rows(), i));
  }

  protected clearAll(): void {
    this.setRows([]);
  }

  protected canIndent(i: number): boolean {
    const r = this.rows();
    return i > 0 && r[i].level <= r[i - 1].level && r[i].level < 7;
  }

  protected add(): void {
    const p = this.pdf();
    if (!p) return;
    const title = this.newTitle().trim();
    const page = this.newPage();
    if (this.rows().length >= MAX_BOOKMARKS) return void this.addError.set('count');
    if (!title || title.length > MAX_TITLE) return void this.addError.set('title');
    if (!Number.isInteger(page) || page < 1 || page > p.pages) return void this.addError.set('page');
    this.addError.set('');
    this.setRows([...this.rows(), { id: this.nextId++, title, page, level: Math.min(this.newLevel(), this.levelOptions().length - 1) }]);
    this.newTitle.set('');
  }

  protected errorText(): string {
    const e = this.listError();
    if (!e) return '';
    return e.kind === 'count' ? this.i18n.t('pbk.err.count', { max: MAX_BOOKMARKS }) : this.i18n.t('pbk.err.' + e.kind, { n: e.index + 1, pages: this.pdf()?.pages ?? 0 });
  }

  protected async save(): Promise<void> {
    const p = this.pdf();
    if (!p || !this.canSave()) return;
    this.busy.set(true);
    this.done.set('');
    this.failed.set(false);
    try {
      const items = this.rows().map(({ title, page, level }) => ({ title, page, level }));
      const r = await writeBookmarks(p.bytes, items);
      if (!r.ok) return void this.failed.set(true);
      downloadPdf(r.bytes, p.base, 'bookmarks', this.i18n.lang());
      this.done.set(this.i18n.t(items.length ? 'pbk.done' : 'pbk.done.none', { n: items.length, size: formatBytes(r.bytes.length, this.i18n.locale()) }));
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
