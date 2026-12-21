// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { SendTo } from '../../shared/send-to';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { ToolHandoff } from '../../shared/tool-handoff';
import {
  FORMAT_MIME,
  MAX_FILES,
  MAX_FILE_BYTES,
  type OutputFormat,
  clampQuality,
  inputMime,
  outputFileName,
  resolveOutputMime,
  uniqueNames,
} from '../image-compressor/image-compressor';
import { detectEncodableFormats } from '../image-compressor/image-processor';
import {
  FLIP_HORIZONTAL,
  FLIP_VERTICAL,
  IDENTITY,
  ROTATE_LEFT,
  ROTATE_RIGHT,
  type Rotation,
  type Transform,
  compose,
  isIdentity,
  toMatrix,
} from './image-rotate-flip';
import { IMAGE_ROTATE_FLIP_DICTIONARIES } from './image-rotate-flip.i18n';
import { transformImage } from './image-rotate-flip.process';
import { SHARE_SCHEMA } from './image-rotate-flip.share';

type Status = 'queued' | 'processing' | 'done' | 'error';

interface Settings {
  /** Trasformazione applicata a tutte le immagini. */
  transform: Transform;
  format: OutputFormat;
  quality: number;
  background: string;
}

interface Item {
  id: number;
  file: File;
  sourceMime: string;
  /** Rotazione in più solo per questa immagine, applicata dopo quella comune. */
  extra: Transform;
  /** Cambia a ogni rotazione dell'immagine: un risultato calcolato con una versione vecchia si scarta. */
  rev: number;
  status: Status;
  error: string;
  srcWidth: number;
  srcHeight: number;
  outWidth: number;
  outHeight: number;
  outBytes: number;
  outMime: string;
  blob: Blob | null;
  resultUrl: string | null;
  outName: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const DEBOUNCE_MS = 300;

@Component({
  selector: 'app-image-rotate-flip',
  imports: [Icon, PrivacyNote, FileDrop, SendTo, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-rotate-flip.page.html',
  styleUrl: './image-rotate-flip.page.scss',
})
export class ImageRotateFlipPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly accept = ACCEPT;
  protected readonly maxFiles = MAX_FILES;

  protected readonly settings = signal<Settings>({ transform: IDENTITY, format: 'original', quality: 92, background: '#ffffff' });
  protected readonly items = signal<Item[]>([]);
  protected readonly supported = signal<ReadonlySet<string>>(new Set(['image/jpeg', 'image/png', 'image/webp']));
  protected readonly notice = signal('');
  protected readonly zipping = signal(false);

  private nextId = 1;
  /** Cambia a ogni modifica delle impostazioni: i risultati di una generazione vecchia si scartano. */
  private generation = 0;
  private running = false;

  protected readonly formats = computed(() => {
    const sup = this.supported();
    const list: { value: OutputFormat; label: string }[] = [
      { value: 'original', label: this.i18n.t('rot.fmt.original') },
      { value: 'jpeg', label: 'JPEG' },
      { value: 'webp', label: 'WebP' },
      { value: 'png', label: 'PNG' },
      { value: 'avif', label: 'AVIF' },
    ];
    return list.filter((f) => f.value === 'original' || sup.has(FORMAT_MIME[f.value]));
  });
  protected readonly qualityDisabled = computed(() => this.settings().format === 'png');
  protected readonly backgroundUsed = computed(() => ['jpeg', 'original'].includes(this.settings().format));

  /** Descrizione a parole della trasformazione comune. */
  protected readonly stateText = computed(() => {
    const t = this.settings().transform;
    if (isIdentity(t)) return this.i18n.t('rot.state.none');
    if (!t.mirror) return this.i18n.t('rot.state.rot', { deg: t.rotation });
    return t.rotation === 0 ? this.i18n.t('rot.state.mirror') : this.i18n.t('rot.state.mirrorrot', { deg: t.rotation });
  });
  /** Matrice CSS della "F" di esempio: mostra che cosa succederebbe a un'immagine. */
  protected readonly glyphTransform = computed(() => {
    const m = toMatrix(this.settings().transform);
    return `matrix(${m[0][0]}, ${m[1][0]}, ${m[0][1]}, ${m[1][1]}, 0, 0)`;
  });

  protected readonly doneCount = computed(() => this.items().filter((i) => i.status === 'done').length);
  protected readonly statusText = computed(() => {
    const list = this.items();
    if (list.length === 0) return '';
    const done = list.filter((i) => i.status === 'done' || i.status === 'error').length;
    if (done < list.length) return this.i18n.t('rot.status.progress', { done, total: list.length });
    return this.i18n.t('rot.status.complete', { count: list.length });
  });

  // ---- stato condiviso (solo impostazioni, mai le immagini) ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const s = this.settings();
    return { rot: s.transform.rotation, mirror: s.transform.mirror, fmt: s.format, q: s.quality, bg: s.background };
  };
  protected restoreShared(data: ShareData): void {
    const d = data as Partial<Record<string, unknown>>;
    this.settings.update((s) => ({
      transform: {
        rotation: typeof d['rot'] === 'number' ? (d['rot'] as Rotation) : s.transform.rotation,
        mirror: typeof d['mirror'] === 'boolean' ? d['mirror'] : s.transform.mirror,
      },
      format: (d['fmt'] as OutputFormat | undefined) ?? s.format,
      quality: typeof d['q'] === 'number' ? d['q'] : s.quality,
      background: typeof d['bg'] === 'string' && /^#[0-9a-fA-F]{6}$/.test(d['bg']) ? d['bg'] : s.background,
    }));
  }

  constructor() {
    this.i18n.register(IMAGE_ROTATE_FLIP_DICTIONARIES);
    // immagini ricevute da un altro strumento
    const rx = inject(ToolHandoff).take('image-rotate-flip');
    if (rx?.files?.length) afterNextRender(() => this.onFiles(rx.files!));
    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      for (const i of this.items()) this.revoke(i);
    });
    if (this.isBrowser) void detectEncodableFormats().then((s) => this.supported.set(s));
    // Impostazioni cambiate: dopo un breve debounce si rielabora tutto
    effect((onCleanup) => {
      this.settings();
      if (untracked(() => this.items().length) === 0) return;
      const t = setTimeout(() => this.requeueAll(), DEBOUNCE_MS);
      onCleanup(() => clearTimeout(t));
    });
  }

  // ---- trasformazione comune: ogni pulsante si somma a quella già scelta ----
  private apply(step: Transform): void {
    this.settings.update((s) => ({ ...s, transform: compose(s.transform, step) }));
  }
  protected rotateLeft(): void {
    this.apply(ROTATE_LEFT);
  }
  protected rotateRight(): void {
    this.apply(ROTATE_RIGHT);
  }
  protected flipHorizontal(): void {
    this.apply(FLIP_HORIZONTAL);
  }
  protected flipVertical(): void {
    this.apply(FLIP_VERTICAL);
  }
  protected resetTransform(): void {
    this.settings.update((s) => ({ ...s, transform: IDENTITY }));
  }
  protected setFormat(v: string): void {
    this.settings.update((s) => ({ ...s, format: v as OutputFormat }));
  }
  protected setQuality(v: string): void {
    this.settings.update((s) => ({ ...s, quality: clampQuality(Number(v)) }));
  }
  protected setBackground(v: string): void {
    this.settings.update((s) => ({ ...s, background: v }));
  }

  // ---- file ----
  protected onFiles(files: File[]): void {
    let rejectedType = 0;
    let rejectedSize = 0;
    let rejectedCount = 0;
    const added: Item[] = [];
    const room = MAX_FILES - this.items().length;
    for (const file of files) {
      const mime = inputMime(file);
      if (!mime) rejectedType++;
      else if (file.size > MAX_FILE_BYTES) rejectedSize++;
      else if (added.length >= room) rejectedCount++;
      else {
        added.push({
          id: this.nextId++,
          file,
          sourceMime: mime,
          extra: IDENTITY,
          rev: 0,
          status: 'queued',
          error: '',
          srcWidth: 0,
          srcHeight: 0,
          outWidth: 0,
          outHeight: 0,
          outBytes: 0,
          outMime: '',
          blob: null,
          resultUrl: null,
          outName: '',
        });
      }
    }
    const msgs: string[] = [];
    if (rejectedType) msgs.push(this.i18n.t('rot.err.type', { n: rejectedType }));
    if (rejectedSize) msgs.push(this.i18n.t('rot.err.big', { n: rejectedSize }));
    if (rejectedCount) msgs.push(this.i18n.t('rot.err.count', { n: rejectedCount, max: MAX_FILES }));
    this.notice.set(msgs.join(' '));
    if (added.length === 0) return;
    this.items.update((l) => [...l, ...added]);
    this.refreshNames();
    void this.run();
  }

  /** Rotazione in più per una sola immagine. */
  protected rotateItem(item: Item, step: Transform): void {
    this.patch(item.id, { extra: compose(item.extra, step), rev: item.rev + 1, status: 'queued' });
    void this.run();
  }
  protected itemLeft(item: Item): void {
    this.rotateItem(item, ROTATE_LEFT);
  }
  protected itemRight(item: Item): void {
    this.rotateItem(item, ROTATE_RIGHT);
  }

  protected remove(item: Item): void {
    this.revoke(item);
    this.items.update((l) => l.filter((i) => i.id !== item.id));
    this.refreshNames();
  }

  protected clearAll(): void {
    this.generation++;
    for (const i of this.items()) this.revoke(i);
    this.items.set([]);
    this.notice.set('');
  }

  private revoke(i: Item): void {
    if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
  }

  private patch(id: number, p: Partial<Item>): void {
    this.items.update((l) => l.map((i) => (i.id === id ? { ...i, ...p } : i)));
  }

  private requeueAll(): void {
    this.generation++;
    this.items.update((l) => l.map((i) => ({ ...i, status: 'queued' as Status })));
    void this.run();
  }

  /** Elabora in sequenza i file in coda (uno alla volta, per contenere la memoria). */
  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const item = this.items().find((i) => i.status === 'queued');
        if (!item) break;
        const gen = this.generation;
        const s = this.settings();
        this.patch(item.id, { status: 'processing' });
        const mime = resolveOutputMime(item.sourceMime, s.format, this.supported());
        try {
          const r = await transformImage(item.file, compose(s.transform, item.extra), mime, s.quality, s.background);
          if (gen !== this.generation) continue;
          const now = this.items().find((i) => i.id === item.id);
          if (!now || now.rev !== item.rev) continue; // rimossa o ruotata nel frattempo
          if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
          this.patch(item.id, {
            status: 'done',
            error: '',
            srcWidth: r.srcWidth,
            srcHeight: r.srcHeight,
            outWidth: r.width,
            outHeight: r.height,
            outBytes: r.blob.size,
            outMime: mime,
            blob: r.blob,
            resultUrl: URL.createObjectURL(r.blob),
          });
          this.refreshNames();
        } catch (e) {
          if (gen !== this.generation || this.items().find((i) => i.id === item.id)?.rev !== item.rev) continue;
          const key = e instanceof Error && e.message === 'size' ? 'rot.err.item.size' : 'rot.err.item';
          this.patch(item.id, { status: 'error', error: key, blob: null });
        }
      }
    } finally {
      this.running = false;
    }
    if (this.items().some((i) => i.status === 'queued')) void this.run();
  }

  private refreshNames(): void {
    const list = this.items();
    const names = uniqueNames(list.map((i) => outputFileName(i.file.name, i.outMime || i.sourceMime)));
    if (list.some((i, n) => i.outName !== names[n])) {
      this.items.set(list.map((i, n) => ({ ...i, outName: names[n] })));
    }
  }

  // ---- download ----
  /** I risultati pronti come file, per "Invia a…". */
  protected readonly doneFiles = (): File[] =>
    this.items()
      .filter((i) => i.status === 'done' && i.blob)
      .map((i) => new File([i.blob!], i.outName, { type: i.outMime }));

  protected download(item: Item): void {
    if (item.blob) saveBytes(item.blob, item.outName, item.outMime);
  }

  protected async downloadZip(): Promise<void> {
    const done = this.items().filter((i) => i.status === 'done' && i.blob);
    if (done.length === 0 || this.zipping()) return;
    this.zipping.set(true);
    try {
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (const i of done) files[i.outName] = new Uint8Array(await i.blob!.arrayBuffer());
      // immagini già compresse: solo archiviazione
      saveBytes(zipSync(files, { level: 0 }), this.i18n.lang() === 'en' ? 'rotated-images.zip' : 'immagini-ruotate.zip', 'application/zip');
    } catch {
      this.notice.set(this.i18n.t('rot.err.zip'));
    } finally {
      this.zipping.set(false);
    }
  }

  // ---- testi per il template ----
  protected size(bytes: number): string {
    return formatBytes(bytes, this.i18n.locale());
  }
  protected dims(w: number, h: number): string {
    return `${w}×${h}`;
  }
  protected statusLabel(s: Status): string {
    return this.i18n.t(`rot.st.${s}`);
  }
  protected formatLabel(mime: string): string {
    return mime.replace('image/', '').toUpperCase();
  }
  protected isIdentity = isIdentity;
}
