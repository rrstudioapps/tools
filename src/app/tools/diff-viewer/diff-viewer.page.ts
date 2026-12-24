// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes, safeFileName } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './diff-viewer.share';
import { DFV_DICTIONARIES } from './diff-viewer.i18n';
import { MAX_PATCH_CHARS, applyPatch, parsePatch, splitRows, unifiedRows, type ApplyResult, type DiffFile, type Patch } from './diff-viewer';

type View = 'split' | 'unified';

/** Righe aperte da subito (le altre si aprono con un clic) e righe mostrate per file. */
const OPEN_BUDGET = 1500;
const ROWS_PER_FILE = 3000;

const lineCount = (f: DiffFile): number => f.hunks.reduce((s, h) => s + h.lines.length, 0);

@Component({
  selector: 'app-diff-viewer',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './diff-viewer.page.html',
  styleUrl: './diff-viewer.page.scss',
})
export class DiffViewerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly text = signal('');
  protected readonly readError = signal('');
  protected readonly view = signal<View>('split');
  protected readonly views = computed<SegmentOption<View>[]>(() => [
    { value: 'split', label: this.i18n.t('dfv.view.split') },
    { value: 'unified', label: this.i18n.t('dfv.view.unified') },
  ]);

  protected readonly tooBig = computed(() => this.text().length > MAX_PATCH_CHARS);
  protected readonly patch = computed<Patch | null>(() => (this.text().trim() === '' || this.tooBig() ? null : parsePatch(this.text())));
  protected readonly error = computed(() => {
    if (this.readError()) return this.readError();
    if (this.tooBig()) return 'tooBig';
    return this.patch()?.files.length === 0 ? 'none' : '';
  });

  /** Aperture scelte dall'utente; si azzerano quando cambia la patch. */
  private readonly toggled = linkedSignal<Patch | null, Record<number, boolean>>({ source: this.patch, computation: () => ({}) });
  private readonly openByDefault = computed(() => {
    let total = 0;
    return (this.patch()?.files ?? []).map((f) => (total += lineCount(f)) <= OPEN_BUDGET || total === lineCount(f));
  });
  protected readonly files = computed(() => {
    const view = this.view();
    const toggled = this.toggled();
    const open = this.openByDefault();
    return (this.patch()?.files ?? []).map((file, index) => {
      const isOpen = toggled[index] ?? open[index];
      let left = ROWS_PER_FILE;
      let cut = false;
      const hunks = !isOpen
        ? []
        : file.hunks.map((h) => {
            const split = view === 'split' ? splitRows(h) : [];
            const unified = view === 'unified' ? unifiedRows(h) : [];
            const shown = Math.min(left, view === 'split' ? split.length : unified.length);
            cut ||= shown < (view === 'split' ? split.length : unified.length);
            left -= shown;
            return {
              header: `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@ ${h.section}`,
              split: split.slice(0, shown),
              unified: unified.slice(0, shown),
            };
          });
      return { file, index, open: isOpen, hunks, cut };
    });
  });

  // --- applicazione ---
  protected readonly target = linkedSignal<Patch | null, number>({ source: this.patch, computation: () => 0 });
  protected readonly original = signal('');
  protected readonly originalName = signal('');
  protected readonly reverse = signal(false);
  /** Esito dell'ultima applicazione: non vale più appena cambia uno degli ingressi. */
  protected readonly result = linkedSignal<unknown, ApplyResult | null>({
    source: computed(() => [this.patch(), this.target(), this.original(), this.reverse()]),
    computation: () => null,
  });
  protected readonly output = computed(() => {
    const r = this.result();
    return r?.ok ? r.text : null;
  });
  protected readonly failure = computed(() => {
    const r = this.result();
    return r && !r.ok ? r.error : null;
  });
  protected readonly offsets = computed(() => {
    const r = this.result();
    return r?.ok ? r.offsets : [];
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shareFields = { view: this.view, reverse: this.reverse };
  protected readonly shareState = (): ShareData => snapshotShare(this.shareFields);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shareFields);
  }

  private token = 0;
  private originalToken = 0;

  constructor() {
    this.i18n.register(DFV_DICTIONARIES);
  }

  protected onText(value: string): void {
    this.token++;
    this.readError.set('');
    this.text.set(value);
  }

  protected async onFile(file: File): Promise<void> {
    const my = ++this.token;
    this.readError.set('');
    try {
      // un file enorme non si legge nemmeno: basta un carattere oltre il limite per l'avviso
      const text = await file.slice(0, MAX_PATCH_CHARS * 4 + 1).text();
      if (my === this.token) this.text.set(text);
    } catch {
      if (my === this.token) this.readError.set('read');
    }
  }

  protected onOriginal(value: string): void {
    this.originalToken++;
    this.originalName.set('');
    this.original.set(value);
  }

  protected async onOriginalFile(file: File): Promise<void> {
    const my = ++this.originalToken;
    this.readError.set('');
    if (file.size > MAX_PATCH_CHARS) {
      this.readError.set('tooBig');
      return;
    }
    try {
      const text = await file.text();
      if (my !== this.originalToken) return;
      this.originalName.set(file.name);
      this.original.set(text);
    } catch {
      if (my === this.originalToken) this.readError.set('read');
    }
  }

  protected setOpen(index: number, open: boolean): void {
    if (this.files()[index]?.open !== open) this.toggled.update((t) => ({ ...t, [index]: open }));
  }

  protected apply(): void {
    const file = this.patch()?.files[this.target()];
    if (file) this.result.set(applyPatch(this.original(), file, this.reverse()));
  }

  protected clear(): void {
    this.token++;
    this.originalToken++;
    this.readError.set('');
    this.text.set('');
    this.original.set('');
    this.originalName.set('');
    this.reverse.set(false);
  }

  protected download(): void {
    const out = this.output();
    const file = this.patch()?.files[this.target()];
    if (out === null || !file) return;
    const fallback = this.i18n.lang() === 'it' ? 'risultato.txt' : 'result.txt';
    const name = this.originalName() || (this.reverse() ? file.oldPath : file.newPath).split('/').pop() || fallback;
    saveBytes(new TextEncoder().encode(out), safeFileName(name, fallback), 'text/plain;charset=utf-8');
  }

  protected title(file: DiffFile): string {
    if (file.oldPath && file.newPath && file.oldPath !== file.newPath && (file.status === 'renamed' || file.status === 'copied')) {
      return `${file.oldPath} → ${file.newPath}`;
    }
    return file.newPath || this.i18n.t('dfv.unnamed');
  }
}
