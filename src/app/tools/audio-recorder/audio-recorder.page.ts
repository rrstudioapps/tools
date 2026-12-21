// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { saveBytes } from '../../shared/download';
import { formatBytes } from '../../shared/text-stats';
import { SHARE_SCHEMA } from './audio-recorder.share';
import { AREC_DICTIONARIES } from './audio-recorder.i18n';
import {
  LIMITS, MAX_WAV_SECONDS, elapsedMs, encodeWav, extForMime, formatDuration, levelFromTimeDomain, mediaErrorKind, newClock, pauseClock,
  pickMime, startClock, type Clock, type MediaErrorKind,
} from './audio-recorder';

type State = 'idle' | 'recording' | 'paused' | 'done';
type ErrKind = MediaErrorKind | 'unsupported' | 'wav';

interface Take {
  url: string;
  blob: Blob;
  ext: string;
  ms: number;
}

@Component({
  selector: 'app-audio-recorder',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audio-recorder.page.html',
  styleUrl: './audio-recorder.page.scss',
})
export class AudioRecorderPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly limits = LIMITS;
  protected readonly maxWavSeconds = MAX_WAV_SECONDS;
  protected readonly state = signal<State>('idle');
  protected readonly devices = signal<{ id: string; label: string }[]>([]);
  protected readonly deviceId = signal('');
  protected readonly limit = signal<number>(15);
  protected readonly echo = signal(true);
  protected readonly noise = signal(true);
  protected readonly gain = signal(true);
  protected readonly error = signal<ErrKind | null>(null);
  protected readonly notice = signal('');
  protected readonly now = signal(0);
  protected readonly level = signal(0);
  protected readonly take = signal<Take | null>(null);
  /** Il browser sta chiedendo il permesso: un secondo clic non deve aprire un'altra richiesta. */
  protected readonly asking = signal(false);
  protected readonly wavBusy = signal(false);
  protected readonly clock = signal<Clock>(newClock());

  protected readonly active = computed(() => this.state() === 'recording' || this.state() === 'paused');
  protected readonly timeText = computed(() => formatDuration(this.active() ? elapsedMs(this.clock(), this.now()) : (this.take()?.ms ?? 0)));
  protected readonly sizeText = computed(() => formatBytes(this.take()?.blob.size ?? 0, this.i18n.locale()));
  protected readonly wavOk = computed(() => (this.take()?.ms ?? 0) <= MAX_WAV_SECONDS * 1000);
  protected readonly levelPct = computed(() => `${Math.round(this.level() * 100)}%`);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ limit: this.limit(), echo: this.echo(), noise: this.noise(), gain: this.gain() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['limit'] === 'number' && (LIMITS as readonly number[]).includes(s['limit'])) this.limit.set(s['limit']);
    if (typeof s['echo'] === 'boolean') this.echo.set(s['echo']);
    if (typeof s['noise'] === 'boolean') this.noise.set(s['noise']);
    if (typeof s['gain'] === 'boolean') this.gain.set(s['gain']);
  }

  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Uint8Array<ArrayBuffer> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mime = '';
  private destroyed = false;
  private readonly onDeviceChange = (): void => void this.loadDevices();

  constructor() {
    this.i18n.register(AREC_DICTIONARIES);
    if (this.browser) {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        this.error.set('unsupported');
      } else {
        void this.loadDevices();
        navigator.mediaDevices.addEventListener?.('devicechange', this.onDeviceChange);
      }
    }
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (this.recorder) this.recorder.onstop = null;
      if (this.browser) navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDeviceChange);
      this.release();
      this.revoke();
    });
  }

  protected setLimit(raw: string): void {
    const n = Number(raw);
    if ((LIMITS as readonly number[]).includes(n)) this.limit.set(n);
  }

  private async loadDevices(): Promise<void> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const mics = all.filter((d) => d.kind === 'audioinput' && d.deviceId);
      this.devices.set(mics.map((d, i) => ({ id: d.deviceId, label: d.label || this.i18n.t('arec.device.n', { n: i + 1 }) })));
      if (this.deviceId() && !mics.some((d) => d.deviceId === this.deviceId())) this.deviceId.set('');
    } catch {
      /* senza elenco si usa il microfono predefinito */
    }
  }

  protected async start(): Promise<void> {
    if (this.asking()) return;
    this.asking.set(true);
    try {
      await this.begin();
    } finally {
      this.asking.set(false);
    }
  }

  private async begin(): Promise<void> {
    if (this.active()) return;
    this.error.set(null);
    this.notice.set('');
    let stream: MediaStream;
    try {
      const id = this.deviceId();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(id ? { deviceId: { exact: id } } : {}),
          echoCancellation: this.echo(),
          noiseSuppression: this.noise(),
          autoGainControl: this.gain(),
        },
      });
    } catch (e) {
      this.error.set(mediaErrorKind((e as { name?: string } | null)?.name ?? ''));
      return;
    }
    // pagina lasciata mentre il browser chiedeva il permesso: il microfono non deve restare acceso
    if (this.destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    void this.loadDevices(); // dopo il permesso i nomi dei microfoni diventano leggibili
    let rec: MediaRecorder;
    const choice = pickMime((m) => MediaRecorder.isTypeSupported(m));
    try {
      rec = new MediaRecorder(stream, choice ? { mimeType: choice.mime } : undefined);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      this.error.set('other');
      return;
    }
    this.revoke();
    this.take.set(null);
    this.stream = stream;
    this.recorder = rec;
    this.mime = rec.mimeType || choice?.mime || '';
    this.chunks = [];
    rec.ondataavailable = (ev): void => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };
    rec.onstop = (): void => this.finish();
    rec.onerror = (): void => {
      this.error.set('other');
      this.stop();
    };
    this.setupMeter(stream);
    const t = Date.now();
    this.now.set(t);
    this.clock.set(startClock(newClock(), t));
    rec.start(1000);
    this.state.set('recording');
    this.timer = setInterval(() => this.tick(), 100);
  }

  protected togglePause(): void {
    const rec = this.recorder;
    if (!rec) return;
    const t = Date.now();
    this.now.set(t);
    if (this.state() === 'recording') {
      rec.pause();
      this.clock.set(pauseClock(this.clock(), t));
      this.level.set(0);
      this.state.set('paused');
    } else if (this.state() === 'paused') {
      rec.resume();
      this.clock.set(startClock(this.clock(), t));
      this.state.set('recording');
    }
  }

  protected stop(): void {
    const rec = this.recorder;
    if (!rec || !this.active()) return;
    const t = Date.now();
    this.now.set(t);
    this.clock.set(pauseClock(this.clock(), t));
    if (rec.state !== 'inactive') rec.stop();
    else this.finish();
  }

  protected discard(): void {
    this.revoke();
    this.take.set(null);
    this.notice.set('');
    this.error.set(null);
    this.level.set(0);
    this.state.set('idle');
  }

  private tick(): void {
    const t = Date.now();
    this.now.set(t);
    if (this.analyser && this.buf && this.state() === 'recording') {
      this.analyser.getByteTimeDomainData(this.buf);
      this.level.set(levelFromTimeDomain(this.buf));
    }
    if (elapsedMs(this.clock(), t) >= this.limit() * 60_000) {
      this.notice.set(this.i18n.t('arec.limitReached', { n: this.limit() }));
      this.stop();
    }
  }

  private finish(): void {
    const ms = elapsedMs(this.clock(), Date.now());
    const blob = new Blob(this.chunks, { type: this.mime || 'audio/webm' });
    this.chunks = [];
    this.release();
    if (blob.size === 0) {
      this.error.set('other');
      this.state.set('idle');
      return;
    }
    this.take.set({ url: URL.createObjectURL(blob), blob, ext: extForMime(this.mime), ms });
    this.level.set(0);
    this.state.set('done');
  }

  private setupMeter(stream: MediaStream): void {
    try {
      const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      this.ctx.createMediaStreamSource(stream).connect(an);
      this.analyser = an;
      this.buf = new Uint8Array(an.fftSize);
    } catch {
      /* senza indicatore di livello si registra lo stesso */
    }
  }

  /** Ferma microfono, indicatore e ciclo di controllo. */
  private release(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.analyser = null;
    this.buf = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private revoke(): void {
    const t = this.take();
    if (t) URL.revokeObjectURL(t.url);
  }

  protected download(): void {
    const t = this.take();
    if (t) saveBytes(t.blob, `${this.i18n.t('arec.file')}.${t.ext}`, t.blob.type);
  }

  /** Decodifica la registrazione e la riscrive come WAV a 16 bit (mono o stereo). */
  protected async downloadWav(): Promise<void> {
    const t = this.take();
    if (!t || this.wavBusy() || !this.wavOk()) return;
    this.wavBusy.set(true);
    this.error.set(null);
    let ctx: AudioContext | null = null;
    try {
      const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error('no audio');
      ctx = new AC();
      const audio = await ctx.decodeAudioData(await t.blob.arrayBuffer());
      const n = Math.min(2, audio.numberOfChannels);
      const channels = Array.from({ length: n }, (_, c) => audio.getChannelData(c));
      saveBytes(encodeWav(channels, audio.sampleRate), `${this.i18n.t('arec.file')}.wav`, 'audio/wav');
    } catch {
      this.error.set('wav');
    } finally {
      this.wavBusy.set(false);
      void ctx?.close().catch(() => undefined);
    }
  }
}
