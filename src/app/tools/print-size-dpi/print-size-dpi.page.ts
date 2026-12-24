// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_FILE_BYTES, PRINT_FORMATS, REFERENCE_DPI, UNIT_MM, type Unit,
  acuityDistanceCm, comfortDistanceCm, fitFormat, mmToPx, pxToMm, quality, simpleRatio, validDpi, validPixels, validSizeMm,
} from './print-size-dpi';
import { DPI_DICTIONARIES } from './print-size-dpi.i18n';
import { SHARE_SCHEMA } from './print-size-dpi.share';

type Mode = 'print' | 'pixels';

@Component({
  selector: 'app-print-size-dpi',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './print-size-dpi.page.html',
  styleUrl: './print-size-dpi.page.scss',
})
export class PrintSizeDpiPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('print');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'print', label: this.i18n.t('dpi.mode.print') },
    { value: 'pixels', label: this.i18n.t('dpi.mode.pixels') },
  ]);
  protected readonly pxW = signal('6000');
  protected readonly pxH = signal('4000');
  protected readonly sizeW = signal('15');
  protected readonly sizeH = signal('10');
  protected readonly unit = signal<Unit>('cm');
  protected readonly units: readonly Unit[] = ['cm', 'mm', 'in'];
  protected readonly dpi = signal('300');
  protected readonly presets = [72, 150, 200, 300, 600];
  protected readonly maxMb = MAX_FILE_BYTES / 1024 / 1024;

  protected readonly fileInfo = signal<{ name: string; w: number; h: number } | null>(null);
  protected readonly fileError = signal<'' | 'file' | 'big'>('');
  /** Contatore delle letture: un'immagine lenta non deve sovrascrivere quella scelta dopo. */
  private reading = 0;

  private num(text: string): number | null {
    return parseDecimal(text, this.i18n.lang());
  }

  private fmt(n: number, decimals = 1): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  protected readonly dpiValue = computed(() => {
    const d = this.num(this.dpi());
    return validDpi(d) ? d : null;
  });

  /** Pixel digitati: un numero intero, con il separatore delle migliaia ammesso. */
  private readonly pixels = computed(() => {
    const w = this.num(this.pxW());
    const h = this.num(this.pxH());
    return validPixels(w) && validPixels(h) ? { w, h } : null;
  });

  private readonly sizeMm = computed(() => {
    const w = this.num(this.sizeW());
    const h = this.num(this.sizeH());
    if (w === null || h === null) return null;
    const k = UNIT_MM[this.unit()];
    return validSizeMm(w * k) && validSizeMm(h * k) ? { w: w * k, h: h * k } : null;
  });

  protected readonly pixelsError = computed(() => this.mode() === 'print' && this.pixels() === null);
  protected readonly sizeError = computed(() => this.mode() === 'pixels' && this.sizeMm() === null);

  protected readonly error = computed(() => {
    if (this.pixelsError()) return this.i18n.t('dpi.err.pixels');
    if (this.sizeError()) return this.i18n.t('dpi.err.size');
    return this.dpiValue() === null ? this.i18n.t('dpi.err.dpi') : '';
  });

  private sizeText(wMm: number, hMm: number): string {
    const unit = this.unit();
    const k = UNIT_MM[unit];
    const decimals = unit === 'mm' ? 0 : unit === 'cm' ? 1 : 2;
    return this.i18n.t('dpi.size', { w: this.fmt(wMm / k, decimals), h: this.fmt(hMm / k, decimals), unit });
  }

  protected readonly result = computed(() => {
    const dpi = this.dpiValue();
    if (dpi === null) return null;
    let px: { w: number; h: number };
    let mm: { w: number; h: number };
    if (this.mode() === 'print') {
      const p = this.pixels();
      if (!p) return null;
      px = p;
      mm = { w: pxToMm(p.w, dpi), h: pxToMm(p.h, dpi) };
    } else {
      const s = this.sizeMm();
      if (!s) return null;
      mm = s;
      px = { w: mmToPx(s.w, dpi), h: mmToPx(s.h, dpi) };
    }
    const print = this.mode() === 'print';
    const ratio = simpleRatio(px.w, px.h);
    const mp = (px.w * px.h) / 1e6;
    return {
      label: this.i18n.t(print ? 'dpi.printAt' : 'dpi.needed', { dpi: this.fmt(dpi) }),
      main: print ? this.sizeText(mm.w, mm.h) : this.i18n.t('dpi.px', { w: this.fmt(px.w, 0), h: this.fmt(px.h, 0) }),
      details: [this.i18n.t('dpi.mp', { n: this.fmt(mp, mp < 1 ? 2 : 1) }), ...(ratio ? [this.i18n.t('dpi.ratio', { r: ratio })] : [])].join(' · '),
      acuity: this.i18n.t('dpi.dist.acuity', { n: this.fmt(acuityDistanceCm(dpi), 0) }),
      comfort: this.i18n.t('dpi.dist.comfort', { n: this.fmt(comfortDistanceCm(mm.w, mm.h), 0) }),
    };
  });

  /** Tabelle della dimensione massima: hanno senso solo partendo dai pixel. */
  protected readonly tables = computed(() => {
    const p = this.pixels();
    if (this.mode() !== 'print' || !p) return null;
    return {
      sizes: REFERENCE_DPI.map((d) => ({ dpi: d, size: this.sizeText(pxToMm(p.w, d), pxToMm(p.h, d)) })),
      formats: PRINT_FORMATS.map((f) => {
        const fit = fitFormat(p.w, p.h, f.w, f.h);
        return {
          id: f.id,
          dpi: this.fmt(fit.dpi, 0),
          quality: this.i18n.t('dpi.q.' + quality(fit.dpi)),
          crop: this.fmt(fit.crop * 100, 0) + '%',
        };
      }),
    };
  });

  protected readonly copyText = computed(() => {
    const r = this.result();
    return r ? [`${r.label}: ${r.main}`, r.details, r.acuity, r.comfort].join('\n') : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, pxW: this.pxW, pxH: this.pxH, sizeW: this.sizeW, sizeH: this.sizeH, unit: this.unit, dpi: this.dpi,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.fileInfo.set(null);
  }

  constructor() {
    this.i18n.register(DPI_DICTIONARIES);
  }

  protected setPixels(which: 'w' | 'h', value: string): void {
    (which === 'w' ? this.pxW : this.pxH).set(value);
    this.fileInfo.set(null);
  }

  protected async load(file: File): Promise<void> {
    const turn = ++this.reading;
    this.fileError.set('');
    this.fileInfo.set(null);
    if (file.size > MAX_FILE_BYTES) return this.fileError.set('big');
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      if (turn !== this.reading) return;
      this.mode.set('print');
      this.pxW.set(String(width));
      this.pxH.set(String(height));
      this.fileInfo.set({ name: file.name, w: width, h: height });
    } catch {
      if (turn === this.reading) this.fileError.set('file');
    }
  }

  protected reset(): void {
    this.reading++;
    this.pxW.set('');
    this.pxH.set('');
    this.sizeW.set('');
    this.sizeH.set('');
    this.dpi.set('300');
    this.fileInfo.set(null);
    this.fileError.set('');
  }
}
