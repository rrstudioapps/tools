// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { inputMime } from '../image-compressor/image-compressor';
import {
  DEFAULT_SETTINGS,
  IMAGE_1X,
  IMAGE_2X,
  LAYOUTS,
  LIMITS,
  MAX_FILE_BYTES,
  MAX_SHEET_PIXELS,
  MAX_SHEET_SIDE,
  MAX_SPRITES,
  PREFIX_MAX,
  clampNumber,
  fitsCanvas,
  isValidPrefix,
  layoutSheet,
  toCss,
  toJson,
  type Layout,
  type NumberKey,
  type Sheet,
  type SheetSettings,
} from './sprite-sheet-generator';
import { SPRITE_SHEET_DICTIONARIES } from './sprite-sheet-generator.i18n';
import { SHARE_SCHEMA } from './sprite-sheet-generator.share';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const PREVIEW_SIDE = 1200;

interface Item {
  id: number;
  name: string;
  width: number;
  height: number;
  bitmap: ImageBitmap;
}

@Component({
  selector: 'app-sprite-sheet-generator',
  imports: [CopyButton, FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sprite-sheet-generator.page.html',
  styleUrl: './sprite-sheet-generator.page.scss',
})
export class SpriteSheetGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly prefixMax = PREFIX_MAX;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<SheetSettings>({ ...DEFAULT_SETTINGS });
  /** Testo del campo prefisso, anche quando non è valido. */
  protected readonly prefixText = signal(DEFAULT_SETTINGS.prefix);
  protected readonly items = signal<Item[]>([]);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  private nextId = 1;
  /** Cambia quando si svuota l'elenco o si lascia la pagina: i caricamenti in corso si fermano. */
  private token = 0;

  protected readonly sheet = computed(() => layoutSheet(this.items(), this.settings()));
  /** Con un foglio troppo grande non si disegna né si scarica nulla. */
  protected readonly ready = computed(() => this.items().length > 0 && fitsCanvas(this.sheet()));
  protected readonly tooBig = computed(() => this.items().length > 0 && !fitsCanvas(this.sheet()));
  protected readonly prefixInvalid = computed(() => !isValidPrefix(this.prefixText()));
  protected readonly css = computed(() => (this.ready() ? toCss(this.sheet(), this.settings().prefix) : ''));
  protected readonly json = computed(() => (this.ready() ? toJson(this.sheet(), 1) : ''));
  protected readonly html = computed(() => {
    const first = this.sheet().frames[0];
    const p = this.settings().prefix;
    return first ? `<span class="${p} ${p}-${first.name}"></span>` : '';
  });
  protected readonly sizeText = computed(() => {
    const s = this.sheet();
    return this.i18n.t(s.scale === 2 ? 'ssg.size2' : 'ssg.size', { n: s.frames.length, w: s.width, h: s.height, w2: s.width * 2, h2: s.height * 2 });
  });
  protected readonly layouts = computed<SegmentOption<Layout>[]>(() => LAYOUTS.map((v) => ({ value: v, label: this.i18n.t('ssg.layout.' + v) })));

  protected readonly shareState = (): ShareData => ({ ...this.settings() });

  constructor() {
    this.i18n.register(SPRITE_SHEET_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.token++;
      for (const item of this.items()) item.bitmap.close();
    });
    effect(() => {
      const canvas = this.canvasRef()?.nativeElement;
      if (!this.browser || !canvas || !this.ready()) return;
      const sheet = this.sheet();
      const k = Math.min(sheet.scale, PREVIEW_SIDE / Math.max(sheet.width, sheet.height));
      this.draw(canvas, this.items(), sheet, k);
    });
  }

  /** Disegna il foglio ingrandito di `k` rispetto alle unità 1x. */
  private draw(canvas: HTMLCanvasElement, items: readonly Item[], sheet: Sheet, k: number): void {
    canvas.width = Math.max(1, Math.round(sheet.width * k));
    canvas.height = Math.max(1, Math.round(sheet.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    for (const f of sheet.frames) {
      // misure dell'immagine di partenza, non della cella: con lati dispari niente deformazioni
      ctx.drawImage(items[f.index].bitmap, f.x * k, f.y * k, (f.sw / sheet.scale) * k, (f.sh / sheet.scale) * k);
    }
  }

  protected patch(p: Partial<SheetSettings>): void {
    this.status.set('');
    this.settings.update((s) => ({ ...s, ...p }));
  }
  protected setNumber(key: NumberKey, input: HTMLInputElement): void {
    const value = clampNumber(key, input.value, this.settings()[key]);
    input.value = String(value);
    this.patch({ [key]: value });
  }
  protected setPrefix(value: string): void {
    this.prefixText.set(value);
    if (isValidPrefix(value)) this.patch({ prefix: value });
  }

  protected restoreShared(data: ShareData): void {
    // lo schema del link ha già validato tipi e valori
    this.patch(data as Partial<SheetSettings>);
    this.prefixText.set(this.settings().prefix);
  }

  protected async onFiles(files: File[]): Promise<void> {
    if (!this.browser || this.loading() || files.length === 0) return;
    this.error.set('');
    this.status.set('');
    this.loading.set(true);
    const token = this.token;
    const errors: string[] = [];
    const free = MAX_SPRITES - this.items().length;
    if (files.length > free) errors.push(this.i18n.t('ssg.err.max', { max: MAX_SPRITES }));
    let pixels = this.items().reduce((t, i) => t + i.width * i.height, 0);
    const added: Item[] = [];
    // in ordine di nome: i fotogrammi numerati restano in sequenza
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const file of sorted.slice(0, Math.max(0, free))) {
      if (!inputMime(file)) errors.push(this.i18n.t('ssg.err.type', { name: file.name }));
      else if (file.size > MAX_FILE_BYTES) errors.push(this.i18n.t('ssg.err.size', { name: file.name }));
      else {
        try {
          const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
          const { width, height } = bitmap;
          if (token !== this.token) {
            bitmap.close();
            break;
          }
          if (pixels + width * height > MAX_SHEET_PIXELS || Math.max(width, height) > MAX_SHEET_SIDE) {
            bitmap.close();
            errors.push(this.i18n.t('ssg.err.pixels', { name: file.name }));
            continue;
          }
          pixels += width * height;
          added.push({ id: this.nextId++, name: file.name, width, height, bitmap });
        } catch {
          errors.push(this.i18n.t('ssg.err.decode', { name: file.name }));
        }
      }
    }
    if (token !== this.token) {
      for (const item of added) item.bitmap.close();
      return;
    }
    this.loading.set(false);
    this.items.update((list) => [...list, ...added]);
    this.error.set(errors.join(' '));
  }

  protected remove(item: Item): void {
    this.status.set('');
    // durante la creazione del file le immagini non si possono chiudere
    if (this.working()) return;
    this.items.update((list) => list.filter((x) => x.id !== item.id));
    item.bitmap.close();
  }

  protected clear(): void {
    this.token++;
    this.loading.set(false);
    for (const item of this.items()) item.bitmap.close();
    this.items.set([]);
    this.error.set('');
    this.status.set('');
  }

  private async png(items: readonly Item[], sheet: Sheet, scale: number): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    try {
      this.draw(canvas, items, sheet, scale);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('encode');
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  protected async download(): Promise<void> {
    if (!this.ready() || this.working()) return;
    // fotografia dell'elenco: il foglio e le immagini restano coerenti fino alla fine
    const items = this.items();
    const sheet = this.sheet();
    const css = this.css();
    const token = this.token;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const { zipSync, strToU8 } = await import('fflate');
      const files: Record<string, Uint8Array> = {
        [IMAGE_1X]: await this.png(items, sheet, 1),
        'sprite.css': strToU8(css),
        'sprite.json': strToU8(toJson(sheet, 1)),
      };
      if (sheet.scale === 2) {
        files[IMAGE_2X] = await this.png(items, sheet, 2);
        files['sprite@2x.json'] = strToU8(toJson(sheet, 2));
      }
      if (token !== this.token) return;
      // i PNG sono già compressi
      saveBytes(zipSync(files, { level: 0 }), 'sprite.zip', 'application/zip');
      this.status.set(this.i18n.t('ssg.done', { name: 'sprite.zip' }));
    } catch {
      this.error.set(this.i18n.t('ssg.err.render'));
    } finally {
      this.working.set(false);
    }
  }
}
