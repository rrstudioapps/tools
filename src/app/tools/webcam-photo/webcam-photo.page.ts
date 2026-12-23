// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { zip } from 'fflate';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_SHOTS, MIME, PHOTO_FORMATS, TIMERS, classifyError, deviceName, fitSize, nextCount, onStreamEnded, openStream, photoName, qualityValue, zipTree,
  type CamError, type PhotoFormat,
} from './webcam-photo';
import { CAM_DICTIONARIES } from './webcam-photo.i18n';
import { SHARE_SCHEMA } from './webcam-photo.share';

type Status = 'idle' | 'starting' | 'live';

interface Shot {
  id: number;
  name: string;
  url: string;
  blob: Blob;
  w: number;
  h: number;
  format: PhotoFormat;
}

interface Cam {
  id: string;
  label: string;
}

@Component({
  selector: 'app-webcam-photo',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './webcam-photo.page.html',
  styleUrl: './webcam-photo.page.scss',
})
export class WebcamPhotoPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  protected readonly status = signal<Status>('idle');
  protected readonly error = signal<CamError | null>(null);
  protected readonly cams = signal<Cam[]>([]);
  protected readonly deviceId = signal('');
  protected readonly mirror = signal(true);
  protected readonly timer = signal('0');
  protected readonly format = signal<PhotoFormat>('png');
  protected readonly quality = signal(90);
  protected readonly countdown = signal<number | null>(null);
  protected readonly shots = signal<Shot[]>([]);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly maxShots = MAX_SHOTS;

  protected readonly formatOptions = computed<SegmentOption<PhotoFormat>[]>(() =>
    PHOTO_FORMATS.map((f) => ({ value: f, label: f.toUpperCase() })),
  );
  protected readonly timerOptions = computed<SegmentOption<string>[]>(() =>
    TIMERS.map((t) => ({ value: String(t), label: t === 0 ? this.i18n.t('cam.timer.off') : this.i18n.t('cam.timer.s', { n: t }) })),
  );
  protected readonly camOptions = computed(() =>
    this.cams().map((c, i) => ({ id: c.id, name: deviceName(c.label, i, this.i18n.t('cam.camera')) })),
  );
  protected readonly live = computed(() => this.status() === 'live');
  protected readonly full = computed(() => this.shots().length >= MAX_SHOTS);
  /** Foto più recente (anteprima grande). */
  protected readonly latest = computed(() => this.shots().at(-1) ?? null);
  /** Galleria dalla più recente. */
  protected readonly gallery = computed(() => [...this.shots()].reverse());
  protected readonly usesQuality = computed(() => this.format() !== 'png');
  protected readonly errorText = computed(() => {
    const e = this.error();
    return e ? this.i18n.t(`cam.err.${e}`) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    format: this.format(),
    quality: this.quality(),
    timer: Number(this.timer()),
    mirror: this.mirror(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['format'] === 'string' && (PHOTO_FORMATS as readonly string[]).includes(s['format'])) this.format.set(s['format'] as PhotoFormat);
    if (typeof s['quality'] === 'number') this.quality.set(s['quality']);
    if (typeof s['timer'] === 'number' && TIMERS.includes(s['timer'])) this.timer.set(String(s['timer']));
    if (typeof s['mirror'] === 'boolean') this.mirror.set(s['mirror']);
  }

  private stream: MediaStream | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private counter = 0;
  private destroyed = false;

  constructor() {
    this.i18n.register(CAM_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.cancelCountdown();
      this.releaseStream();
      for (const s of this.shots()) URL.revokeObjectURL(s.url);
    });
  }

  /** Accende la fotocamera (serve un gesto dell'utente: il browser chiede il permesso). */
  protected async start(): Promise<void> {
    if (!this.browser || this.status() === 'starting') return;
    this.cancelCountdown();
    this.releaseStream();
    this.error.set(null);
    this.notice.set('');
    const md = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') {
      this.error.set(window.isSecureContext ? 'unsupported' : 'insecure');
      this.status.set('idle');
      return;
    }
    this.status.set('starting');
    try {
      const stream = await openStream(
        (c) => md.getUserMedia(c),
        () => this.deviceId(),
        () => this.deviceId.set(''),
        () => !this.destroyed,
      );
      if (!stream) return;
      this.stream = stream;
      onStreamEnded(stream, () => {
        if (this.stream !== stream) return;
        this.stop();
        this.error.set('ended');
      });
      const el = this.video()?.nativeElement;
      if (el) {
        el.srcObject = stream;
        await el.play().catch(() => undefined);
      }
      // nel frattempo la pagina può essere stata lasciata o il video essersi interrotto
      if (this.destroyed || this.stream !== stream) return;
      this.status.set('live');
      await this.refreshCams();
    } catch (e) {
      this.error.set(classifyError(e));
      this.status.set('idle');
    }
  }

  protected stop(): void {
    this.cancelCountdown();
    this.releaseStream();
    this.status.set('idle');
  }

  protected chooseCam(id: string): void {
    this.deviceId.set(id);
    if (this.live()) void this.start();
  }

  private async refreshCams(): Promise<void> {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      if (this.destroyed) return;
      this.cams.set(list.filter((d) => d.kind === 'videoinput').map((d) => ({ id: d.deviceId, label: d.label })));
      // se non è stata scelta una fotocamera, si segna quella in uso
      const used = this.stream?.getVideoTracks()[0]?.getSettings().deviceId;
      if (!this.deviceId() && used && this.cams().some((c) => c.id === used)) this.deviceId.set(used);
    } catch {
      this.cams.set([]);
    }
  }

  private releaseStream(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    const el = this.video()?.nativeElement;
    if (el) el.srcObject = null;
  }

  /** Scatta subito o dopo il timer. */
  protected shoot(): void {
    if (!this.live() || this.full() || this.busy() || this.countdown() !== null) return;
    const t = Number(this.timer());
    if (t === 0) {
      void this.capture();
      return;
    }
    this.countdown.set(t);
    this.tick = setInterval(() => {
      const n = nextCount(this.countdown() ?? 0);
      if (n === 0) {
        this.cancelCountdown();
        void this.capture();
      } else {
        this.countdown.set(n);
      }
    }, 1000);
  }

  protected cancelCountdown(): void {
    if (this.tick !== null) clearInterval(this.tick);
    this.tick = null;
    this.countdown.set(null);
  }

  private async capture(): Promise<void> {
    const el = this.video()?.nativeElement;
    const dim = el ? fitSize(el.videoWidth, el.videoHeight) : null;
    if (!el || !dim) {
      this.notice.set(this.i18n.t('cam.err.notReady'));
      return;
    }
    this.busy.set(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = dim.w;
      canvas.height = dim.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      // la foto è come l'anteprima: se lo specchio è attivo, anche il file è specchiato
      if (this.mirror()) {
        ctx.translate(dim.w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(el, 0, 0, dim.w, dim.h);
      const fmt = this.format();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[fmt], qualityValue(this.quality())));
      canvas.width = canvas.height = 0;
      if (!blob || blob.type !== MIME[fmt] || this.destroyed) throw new Error('encode');
      const id = ++this.counter;
      this.shots.update((l) => [...l, { id, name: photoName(id, fmt), url: URL.createObjectURL(blob), blob, w: dim.w, h: dim.h, format: fmt }]);
      this.notice.set(this.i18n.t('cam.done', { n: this.shots().length }));
    } catch {
      this.notice.set(this.i18n.t('cam.err.encode'));
    } finally {
      this.busy.set(false);
    }
  }

  protected download(s: Shot): void {
    saveBytes(s.blob, s.name, MIME[s.format]);
  }

  protected remove(s: Shot): void {
    URL.revokeObjectURL(s.url);
    this.shots.update((l) => l.filter((x) => x.id !== s.id));
    this.notice.set(this.i18n.t('cam.removed'));
  }

  protected clearAll(): void {
    for (const s of this.shots()) URL.revokeObjectURL(s.url);
    this.shots.set([]);
    this.notice.set(this.i18n.t('cam.cleared'));
  }

  protected async downloadZip(): Promise<void> {
    if (!this.browser || this.shots().length === 0 || this.busy()) return;
    this.busy.set(true);
    try {
      const files = await Promise.all(this.shots().map(async (s) => ({ name: s.name, data: new Uint8Array(await s.blob.arrayBuffer()) })));
      const out = await new Promise<Uint8Array>((resolve, reject) => zip(zipTree(files), (err, data) => (err ? reject(err) : resolve(data))));
      saveBytes(out, 'webcam-photos.zip', 'application/zip');
      this.notice.set(this.i18n.t('cam.zip.done', { n: files.length }));
    } catch {
      this.notice.set(this.i18n.t('cam.err.encode'));
    } finally {
      this.busy.set(false);
    }
  }

  protected setQuality(v: string): void {
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) this.quality.set(Math.min(100, Math.max(10, n)));
  }
}
