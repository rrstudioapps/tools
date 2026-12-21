// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes, safeFileName } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { formatBytes } from '../../shared/text-stats';
import { LoadedPdf, downloadPdf } from '../pdf-common/pdf-file';
import { PdfSource } from '../pdf-common/pdf-source';
import {
  AttachError,
  AttachmentInfo,
  MAX_DESCRIPTION,
  MAX_FILE_BYTES,
  MAX_NAME,
  MAX_NEW_FILES,
  MAX_TOTAL_NEW_BYTES,
  NewAttachment,
  applyAttachments,
  checkNewAttachments,
  extractAttachment,
  guessMime,
  listAttachments,
} from './pdf-attachments';
import { PDF_ATTACHMENTS_DICTIONARIES } from './pdf-attachments.i18n';

interface Pending extends NewAttachment {
  id: number;
}

@Component({
  selector: 'app-pdf-attachments',
  imports: [Icon, PrivacyNote, PdfSource],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-attachments.page.html',
  styleUrl: './pdf-attachments.page.scss',
})
export class PdfAttachmentsPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxName = MAX_NAME;
  protected readonly maxDesc = MAX_DESCRIPTION;
  protected readonly limits = {
    file: formatBytes(MAX_FILE_BYTES, 'it'),
    total: formatBytes(MAX_TOTAL_NEW_BYTES, 'it'),
    count: MAX_NEW_FILES,
  };
  protected readonly pdf = signal<LoadedPdf | null>(null);
  protected readonly existing = signal<AttachmentInfo[]>([]);
  protected readonly removed = signal<number[]>([]);
  protected readonly pending = signal<Pending[]>([]);
  /** Errore nell'aggiunta di un file (troppo grande, troppi): nome del file e tipo. */
  protected readonly pickError = signal<{ kind: 'size' | 'count' | 'read'; name: string } | null>(null);
  protected readonly busy = signal(false);
  protected readonly done = signal('');
  protected readonly failed = signal(false);
  private nextId = 1;

  /** Errore di insieme sui file da aggiungere (nomi, duplicati con gli allegati che restano, dimensioni). */
  protected readonly checkError = computed<AttachError | null>(() => {
    const gone = new Set(this.removed());
    const kept = this.existing().filter((a) => !gone.has(a.index)).map((a) => a.name);
    return checkNewAttachments(kept, this.pending());
  });
  protected readonly pendingBytes = computed(() => this.pending().reduce((n, p) => n + p.bytes.length, 0));
  protected readonly canSave = computed(() => !!this.pdf() && !this.busy() && !this.checkError() && (this.removed().length > 0 || this.pending().length > 0));

  constructor() {
    this.i18n.register(PDF_ATTACHMENTS_DICTIONARIES);
  }

  protected size(n: number | null): string {
    return n === null ? '—' : formatBytes(n, this.i18n.locale());
  }

  private reset(): void {
    this.done.set('');
    this.failed.set(false);
  }

  protected async onLoaded(p: LoadedPdf): Promise<void> {
    this.reset();
    this.pickError.set(null);
    try {
      const list = await listAttachments(p.bytes);
      this.pdf.set(p);
      this.existing.set(list.items);
      this.removed.set([]);
      this.pending.set([]);
    } catch {
      this.pdf.set(null);
      this.failed.set(true);
    }
  }

  protected onCleared(): void {
    this.pdf.set(null);
    this.existing.set([]);
    this.removed.set([]);
    this.pending.set([]);
  }

  protected isRemoved(i: number): boolean {
    return this.removed().includes(i);
  }

  protected toggleRemove(i: number): void {
    this.reset();
    this.removed.update((r) => (r.includes(i) ? r.filter((x) => x !== i) : [...r, i]));
  }

  protected async extract(a: AttachmentInfo): Promise<void> {
    const p = this.pdf();
    if (!p) return;
    this.reset();
    try {
      const e = await extractAttachment(p.bytes, a.index);
      if (!e) return void this.failed.set(true);
      saveBytes(e.bytes, safeFileName(e.name, this.i18n.lang() === 'en' ? 'attachment' : 'allegato'), e.mime || 'application/octet-stream');
    } catch {
      this.failed.set(true);
    }
  }

  protected async onFiles(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.reset();
    this.pickError.set(null);
    const next = [...this.pending()];
    for (const f of files) {
      if (next.length >= MAX_NEW_FILES) return void this.finishPick(next, { kind: 'count', name: f.name });
      if (f.size > MAX_FILE_BYTES) return void this.finishPick(next, { kind: 'size', name: f.name });
      try {
        next.push({ id: this.nextId++, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), mime: guessMime(f.name, f.type), description: '' });
      } catch {
        return void this.finishPick(next, { kind: 'read', name: f.name });
      }
    }
    this.finishPick(next, null);
  }

  private finishPick(list: Pending[], err: { kind: 'size' | 'count' | 'read'; name: string } | null): void {
    this.pending.set(list);
    this.pickError.set(err);
  }

  protected setPending(id: number, field: 'name' | 'description', e: Event): void {
    this.reset();
    const value = (e.target as HTMLInputElement).value;
    this.pending.update((l) => l.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }

  protected removePending(id: number): void {
    this.reset();
    this.pending.update((l) => l.filter((p) => p.id !== id));
  }

  protected async save(): Promise<void> {
    const p = this.pdf();
    if (!p || !this.canSave()) return;
    this.busy.set(true);
    this.reset();
    try {
      const r = await applyAttachments(p.bytes, { remove: this.removed(), add: this.pending() });
      if (!r.ok) return void this.failed.set(true);
      downloadPdf(r.bytes, p.base, 'attachments', this.i18n.lang());
      this.done.set(this.i18n.t('pat.done', { added: this.pending().length, removed: this.removed().length, size: formatBytes(r.bytes.length, this.i18n.locale()) }));
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
