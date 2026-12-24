// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { LoadedPdf, downloadPdf } from '../pdf-common/pdf-file';
import { PdfSource } from '../pdf-common/pdf-source';
import { openPdf, renderThumb } from '../pdf-tools/pdf-thumbs';
import { MAX_PAGES, buildOverlay, type Fit, type Layer, type OverlayError, type OverlayOptions, type PageChoice } from './pdf-overlay';
import { POV_DICTIONARIES } from './pdf-overlay.i18n';
import { SHARE_SCHEMA } from './pdf-overlay.share';

@Component({
  selector: 'app-pdf-overlay',
  imports: [Icon, PrivacyNote, PdfSource, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-overlay.page.html',
  styleUrl: './pdf-overlay.page.scss',
})
export class PdfOverlayPage {
  protected readonly i18n = inject(I18nService);
  protected readonly base = signal<LoadedPdf | null>(null);
  protected readonly stamp = signal<LoadedPdf | null>(null);
  protected readonly layer = signal<Layer>('under');
  protected readonly pages = signal<PageChoice>('all');
  protected readonly fit = signal<Fit>('fit');
  protected readonly stampPage = signal(1);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal('');
  protected readonly preview = signal('');
  protected readonly previewBusy = signal(false);
  private readonly previewCode = signal<OverlayError | 'build' | null>(null);

  protected readonly previewError = computed(() => this.message(this.previewCode()));
  protected readonly stampPageInvalid = computed(() => this.previewCode() === 'stampPage');

  protected readonly layers = computed<SegmentOption<Layer>[]>(() => [
    { value: 'under', label: this.i18n.t('pov.l.under') },
    { value: 'over', label: this.i18n.t('pov.l.over') },
  ]);
  protected readonly choices = computed<SegmentOption<PageChoice>[]>(() => [
    { value: 'all', label: this.i18n.t('pov.p.all') },
    { value: 'first', label: this.i18n.t('pov.p.first') },
    { value: 'others', label: this.i18n.t('pov.p.others') },
  ]);
  protected readonly fits = computed<SegmentOption<Fit>[]>(() => [
    { value: 'fit', label: this.i18n.t('pov.f.fit') },
    { value: 'center', label: this.i18n.t('pov.f.center') },
  ]);

  private readonly options = computed<OverlayOptions>(() => ({ layer: this.layer(), pages: this.pages(), fit: this.fit(), stampPage: this.stampPage() }));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.options() });

  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Numero progressivo di file e impostazioni: i risultati vecchi vengono scartati. */
  private generation = 0;

  constructor() {
    this.i18n.register(POV_DICTIONARIES);
    // l'anteprima si rifà (con una piccola attesa) a ogni cambio di file o di impostazioni
    effect(() => {
      const b = this.base();
      const s = this.stamp();
      const o = this.options();
      untracked(() => {
        if (this.timer) clearTimeout(this.timer);
        const gen = ++this.generation;
        this.done.set('');
        this.error.set('');
        this.busy.set(false);
        if (!b || !s) {
          this.setPreview('');
          this.previewCode.set(null);
          this.previewBusy.set(false);
          return;
        }
        this.previewBusy.set(true);
        this.timer = setTimeout(() => void this.render(b, s, o, gen), 250);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
      this.generation++;
      this.setPreview('');
    });
  }

  protected restoreShared(d: ShareData): void {
    if (d['layer'] === 'under' || d['layer'] === 'over') this.layer.set(d['layer']);
    if (d['pages'] === 'all' || d['pages'] === 'first' || d['pages'] === 'others') this.pages.set(d['pages']);
    if (d['fit'] === 'fit' || d['fit'] === 'center') this.fit.set(d['fit']);
    if (typeof d['stampPage'] === 'number') this.stampPage.set(d['stampPage']);
  }

  protected setStampPage(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    this.stampPage.set(raw === '' ? NaN : Number(raw));
  }

  private message(code: OverlayError | 'build' | null): string {
    if (!code) return '';
    if (code === 'build') return this.i18n.t('pc.err.build');
    return this.i18n.t('pov.err.' + code, { max: MAX_PAGES, pages: this.stamp()?.pages ?? 1 });
  }

  private setPreview(url: string): void {
    const old = this.preview();
    if (old) URL.revokeObjectURL(old);
    this.preview.set(url);
  }

  private async render(b: LoadedPdf, s: LoadedPdf, o: OverlayOptions, gen: number): Promise<void> {
    try {
      const r = await buildOverlay(b.bytes, s.bytes, o, true);
      if (gen !== this.generation) return;
      if (!r.ok) {
        this.setPreview('');
        this.previewCode.set(r.error);
        return;
      }
      const doc = await openPdf(r.bytes);
      let thumb: Blob | null;
      try {
        thumb = await renderThumb(doc, 0);
      } finally {
        void doc.loadingTask.destroy();
      }
      if (gen !== this.generation) return;
      this.setPreview(thumb ? URL.createObjectURL(thumb) : '');
      this.previewCode.set(null);
    } catch {
      if (gen !== this.generation) return;
      this.setPreview('');
      this.previewCode.set('build');
    } finally {
      if (gen === this.generation) this.previewBusy.set(false);
    }
  }

  protected async go(): Promise<void> {
    const b = this.base();
    const s = this.stamp();
    if (!b || !s || this.busy()) return;
    const gen = this.generation;
    this.busy.set(true);
    this.error.set('');
    this.done.set('');
    try {
      const layer = this.layer();
      const r = await buildOverlay(b.bytes, s.bytes, this.options());
      if (gen !== this.generation) return;
      if (!r.ok) {
        this.error.set(this.message(r.error));
        return;
      }
      const suffix = layer === 'under' ? { it: 'con-sfondo', en: 'with-background' } : { it: 'sovrapposto', en: 'overlaid' };
      const name = downloadPdf(r.bytes, b.base, suffix, this.i18n.lang());
      this.done.set(this.i18n.t('pc.done', { name, size: formatBytes(r.bytes.length, this.i18n.locale()) }));
    } catch {
      if (gen === this.generation) this.error.set(this.i18n.t('pc.err.build'));
    } finally {
      if (gen === this.generation) this.busy.set(false);
    }
  }
}
