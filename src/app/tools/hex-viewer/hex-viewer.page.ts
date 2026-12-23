// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import {
  BYTES_PER_ROW, MAX_COPY_BYTES, MAX_FILE_BYTES, PAGE_BYTES, countMatches, detectTypes, findNext, foldsCase, formatOffset,
  interpret, localFloat, pageCount, pageRows, parseOffset, parsePattern, rangeHex, rowCount, searchFrom, typeName,
} from './hex-viewer';
import { HXV_DICTIONARIES } from './hex-viewer.i18n';
import { SHARE_SCHEMA } from './hex-viewer.share';

type SearchKind = 'hex' | 'text';

@Component({
  selector: 'app-hex-viewer',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hex-viewer.page.html',
  styleUrl: './hex-viewer.page.scss',
  host: { '(document:mouseup)': 'dragging = false' },
})
export class HexViewerPage {
  protected readonly i18n = inject(I18nService);
  private readonly doc = inject(DOCUMENT);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

  // Impostazioni (condivisibili)
  protected readonly searchKind = signal<SearchKind>('hex');
  protected readonly ignoreCase = signal(false);
  protected readonly upper = signal(true);

  protected readonly data = signal<Uint8Array | null>(null);
  protected readonly fileName = signal('');
  protected readonly fileSize = signal(0);
  protected readonly fileError = signal('');
  protected readonly page = signal(0);
  protected readonly anchor = signal<number | null>(null);
  protected readonly cursor = signal<number | null>(null);
  protected readonly searchText = signal('');
  protected readonly gotoText = signal('');
  protected readonly searchError = signal('');
  protected readonly gotoError = signal('');
  protected readonly status = signal('');
  protected dragging = false;

  protected readonly searchKinds = computed<SegmentOption<SearchKind>[]>(() => [
    { value: 'hex', label: this.i18n.t('hxv.search.hex') },
    { value: 'text', label: this.i18n.t('hxv.search.text') },
  ]);

  protected readonly length = computed(() => this.data()?.length ?? 0);
  protected readonly totalRows = computed(() => rowCount(this.length()));
  protected readonly bytesPerRow = BYTES_PER_ROW;
  protected readonly pages = computed(() => pageCount(this.length()));
  protected readonly rows = computed(() => {
    const d = this.data();
    return d ? pageRows(d, this.page(), this.upper()) : [];
  });
  protected readonly pageFrom = computed(() => formatOffset(this.page() * PAGE_BYTES, this.upper()));
  protected readonly pageTo = computed(() => formatOffset(Math.max(0, Math.min(this.length(), (this.page() + 1) * PAGE_BYTES) - 1), this.upper()));
  protected readonly columns = Array.from({ length: BYTES_PER_ROW }, (_, i) => i.toString(16).toUpperCase());

  protected readonly types = computed(() => {
    const d = this.data();
    return d ? detectTypes(d) : [];
  });
  protected readonly typeNames = computed(() => this.types().map((s) => typeName(s, this.i18n.lang())));
  protected readonly alsoTypes = computed(() => this.typeNames().slice(1).join(', '));
  protected readonly sizeText = computed(() => formatBytes(this.fileSize(), this.i18n.lang()));
  protected readonly truncated = computed(() => this.fileSize() > this.length());

  /** Intervallo selezionato (estremi compresi), -1 se non c'è selezione. */
  protected readonly selFrom = computed(() => {
    const a = this.anchor();
    const c = this.cursor();
    return a === null || c === null ? -1 : Math.min(a, c);
  });
  protected readonly selTo = computed(() => {
    const a = this.anchor();
    const c = this.cursor();
    return a === null || c === null ? -1 : Math.max(a, c);
  });
  protected readonly selLength = computed(() => (this.selFrom() < 0 ? 0 : this.selTo() - this.selFrom() + 1));
  protected readonly activeId = computed(() => {
    const c = this.cursor();
    return c !== null && Math.floor(c / PAGE_BYTES) === this.page() ? 'hxv-c-' + c : null;
  });
  protected readonly selSummary = computed(() =>
    this.selFrom() < 0
      ? ''
      : this.i18n.t('hxv.sel.summary', { from: '0x' + formatOffset(this.selFrom(), this.upper()), n: this.selLength() }),
  );
  protected readonly selHex = computed(() => {
    const d = this.data();
    return d && this.selFrom() >= 0 ? rangeHex(d, this.selFrom(), this.selTo(), this.upper()) : '';
  });
  protected readonly interpretation = computed(() => {
    const d = this.data();
    if (!d || this.selFrom() < 0) return [];
    const lang = this.i18n.lang();
    return interpret(d, this.selFrom(), this.selLength()).map((it) =>
      it.value !== null && /^f(32|64)/.test(it.id) ? { ...it, value: localFloat(it.value, lang) } : it,
    );
  });
  protected readonly copyCapped = computed(() => this.selLength() > MAX_COPY_BYTES);
  protected readonly pageText = computed(() =>
    this.i18n.t('hxv.page.of', { n: this.page() + 1, total: this.pages(), from: '0x' + this.pageFrom(), to: '0x' + this.pageTo() }),
  );

  // Link di condivisione: solo impostazioni
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { searchKind: this.searchKind, ignoreCase: this.ignoreCase, upper: this.upper };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(HXV_DICTIONARIES);
  }

  /** Cresce a ogni file scelto (o azzeramento): una lettura superata non sovrascrive quella nuova. */
  private loadId = 0;

  protected async onFile(f: File): Promise<void> {
    const id = ++this.loadId;
    this.fileError.set('');
    this.status.set('');
    this.searchError.set('');
    this.gotoError.set('');
    try {
      const bytes = new Uint8Array(await f.slice(0, MAX_FILE_BYTES).arrayBuffer());
      if (id !== this.loadId) return;
      if (bytes.length === 0) {
        this.data.set(null);
        this.fileError.set(this.i18n.t('hxv.file.empty'));
        return;
      }
      this.data.set(bytes);
      this.fileName.set(f.name);
      this.fileSize.set(f.size);
      this.page.set(0);
      this.anchor.set(0);
      this.cursor.set(0);
    } catch {
      if (id !== this.loadId) return;
      this.data.set(null);
      this.fileError.set(this.i18n.t('hxv.file.error'));
    }
  }

  // ---------- Pagine e selezione ----------

  protected setPage(p: number): void {
    this.page.set(Math.max(0, Math.min(this.pages() - 1, Math.trunc(p) || 0)));
  }

  /** Porta in vista il byte `i`: cambia pagina se serve e scorre fino alla cella. */
  private reveal(i: number): void {
    this.page.set(Math.floor(i / PAGE_BYTES));
    setTimeout(() => this.doc.getElementById('hxv-c-' + i)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }

  private select(from: number, to: number): void {
    this.anchor.set(from);
    this.cursor.set(to);
    this.reveal(to);
  }

  protected down(e: MouseEvent, i: number): void {
    e.preventDefault();
    this.grid()?.nativeElement.focus({ preventScroll: true });
    this.dragging = true;
    if (e.shiftKey && this.anchor() !== null) this.cursor.set(i);
    else {
      this.anchor.set(i);
      this.cursor.set(i);
    }
  }

  protected over(i: number): void {
    if (this.dragging) this.cursor.set(i);
  }

  protected onFocus(): void {
    if (this.cursor() === null && this.length() > 0) {
      const i = this.page() * PAGE_BYTES;
      this.anchor.set(i);
      this.cursor.set(i);
    }
  }

  protected onKey(e: KeyboardEvent): void {
    const len = this.length();
    if (len === 0) return;
    const cur = this.cursor() ?? 0;
    const rowStart = cur - (cur % BYTES_PER_ROW);
    let next: number;
    switch (e.key) {
      case 'ArrowLeft': next = cur - 1; break;
      case 'ArrowRight': next = cur + 1; break;
      case 'ArrowUp': next = cur - BYTES_PER_ROW; break;
      case 'ArrowDown': next = cur + BYTES_PER_ROW; break;
      case 'PageUp': next = cur - 16 * BYTES_PER_ROW; break;
      case 'PageDown': next = cur + 16 * BYTES_PER_ROW; break;
      case 'Home': next = e.ctrlKey ? 0 : rowStart; break;
      case 'End': next = e.ctrlKey ? len - 1 : rowStart + BYTES_PER_ROW - 1; break;
      case 'Escape':
        this.anchor.set(cur);
        return;
      case 'a':
      case 'A':
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        this.select(0, len - 1);
        return;
      default:
        return;
    }
    e.preventDefault();
    next = Math.max(0, Math.min(len - 1, next));
    this.select(e.shiftKey ? (this.anchor() ?? cur) : next, next);
  }

  // ---------- Ricerca e vai a ----------

  protected search(backwards: boolean): void {
    const d = this.data();
    this.status.set('');
    if (!d) return;
    const p = parsePattern(this.searchText(), this.searchKind());
    if (!p.ok) {
      this.searchError.set(this.i18n.t('hxv.search.err.' + p.error, { pos: p.pos ?? 0, char: p.char ?? '' }));
      return;
    }
    this.searchError.set('');
    const ignoreCase = foldsCase(this.searchKind(), this.ignoreCase());
    const from = searchFrom(d, p.bytes, this.selFrom(), this.selLength(), backwards, ignoreCase);
    const found = findNext(d, p.bytes, from, backwards, ignoreCase);
    if (!found) {
      this.status.set(this.i18n.t('hxv.search.none'));
      return;
    }
    this.select(found.index, found.index + p.bytes.length - 1);
    const { count, capped } = countMatches(d, p.bytes, ignoreCase);
    const offset = '0x' + formatOffset(found.index, this.upper());
    const msg = this.i18n.t(capped ? 'hxv.search.foundMore' : 'hxv.search.found', { offset, n: count });
    this.status.set(found.wrapped ? msg + ' ' + this.i18n.t('hxv.search.wrapped') : msg);
  }

  protected onSearchKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    this.search(e.shiftKey);
  }

  protected goto(): void {
    const d = this.data();
    this.status.set('');
    if (!d) return;
    const n = parseOffset(this.gotoText(), d.length);
    if (n === null) {
      this.gotoError.set(this.i18n.t('hxv.goto.err', { max: d.length - 1 }));
      return;
    }
    this.gotoError.set('');
    this.select(n, n);
    this.status.set(this.i18n.t('hxv.goto.ok', { offset: '0x' + formatOffset(n, this.upper()) }));
  }

  protected onGotoKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    this.goto();
  }

  protected clearFile(): void {
    this.loadId++;
    this.data.set(null);
    this.searchText.set('');
    this.gotoText.set('');
    this.searchError.set('');
    this.gotoError.set('');
    this.anchor.set(null);
    this.cursor.set(null);
    this.page.set(0);
    this.status.set('');
    this.fileError.set('');
  }
}
