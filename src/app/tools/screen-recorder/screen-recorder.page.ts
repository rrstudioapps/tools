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
import { SHARE_SCHEMA } from './screen-recorder.share';
import { SREC_DICTIONARIES } from './screen-recorder.i18n';
import {
  LIMITS, audioWarnings, captureErrorKind, elapsedMs, extForMime, formatDuration, newClock, pauseClock, pickMime, startClock, supportState,
  type CaptureErrorKind, type Clock, type SupportState,
} from './screen-recorder';

type State = 'idle' | 'recording' | 'paused' | 'done';
type ErrKind = CaptureErrorKind | 'nodisplay' | 'norecorder' | 'empty';

interface Take {
  url: string;
  blob: Blob;
  ext: string;
  ms: number;
}

@Component({
  selector: 'app-screen-recorder',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './screen-recorder.page.html',
  styleUrl: './screen-recorder.page.scss',
})
export class ScreenRecorderPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly limits = LIMITS;
  protected readonly state = signal<State>('idle');
  protected readonly limit = signal<number>(15);
  protected readonly system = signal(true);
  protected readonly mic = signal(false);
  protected readonly support = signal<SupportState>('ok');
  protected readonly error = signal<ErrKind | null>(null);
  protected readonly notes = signal<string[]>([]);
  protected readonly now = signal(0);
  protected readonly clock = signal<Clock>(newClock());
  protected readonly take = signal<Take | null>(null);
  /** Il browser sta chiedendo il permesso: un secondo clic non deve aprire un'altra richiesta. */
  protected readonly asking = signal(false);

  protected readonly active = computed(() => this.state() === 'recording' || this.state() === 'paused');
  protected readonly timeText = computed(() => formatDuration(this.active() ? elapsedMs(this.clock(), this.now()) : (this.take()?.ms ?? 0)));
  protected readonly sizeText = computed(() => formatBytes(this.take()?.blob.size ?? 0, this.i18n.locale()));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ limit: this.limit(), system: this.system(), mic: this.mic() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['limit'] === 'number' && (LIMITS as readonly number[]).includes(s['limit'])) this.limit.set(s['limit']);
    if (typeof s['system'] === 'boolean') this.system.set(s['system']);
    if (typeof s['mic'] === 'boolean') this.mic.set(s['mic']);
  }

  private display: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mime = '';
  private destroyed = false;

  constructor() {
    this.i18n.register(SREC_DICTIONARIES);
    if (this.browser) {
      const s = supportState(typeof navigator.mediaDevices?.getDisplayMedia === 'function', typeof MediaRecorder !== 'undefined');
      this.support.set(s);
      if (s !== 'ok') this.error.set(s);
    }
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (this.recorder) this.recorder.onstop = null;
      this.release();
      this.revoke();
    });
  }

  protected setLimit(raw: string): void {
    const n = Number(raw);
    if ((LIMITS as readonly number[]).includes(n)) this.limit.set(n);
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
    if (this.active() || this.support() !== 'ok') return;
    this.error.set(null);
    this.notes.set([]);
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: this.system() });
    } catch (e) {
      this.error.set(captureErrorKind((e as { name?: string } | null)?.name ?? ''));
      return;
    }
    // microfono facoltativo: se manca o è negato si registra comunque lo schermo, con un avviso
    let micStream: MediaStream | null = null;
    if (this.mic() && !this.destroyed) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        micStream = null;
      }
    }
    // pagina lasciata, o condivisione già interrotta, mentre il browser chiedeva i permessi: niente resta acceso
    if (this.destroyed || display.getVideoTracks()[0]?.readyState === 'ended') {
      display.getTracks().forEach((t) => t.stop());
      micStream?.getTracks().forEach((t) => t.stop());
      return;
    }
    const systemTracks = display.getAudioTracks();
    const micTracks = micStream?.getAudioTracks() ?? [];
    const warns = audioWarnings(this.system(), systemTracks.length, this.mic(), micTracks.length > 0);
    this.notes.set(warns.map((w) => this.i18n.t('srec.note.' + w)));

    let audio: MediaStreamTrack[] = [...systemTracks, ...micTracks];
    if (systemTracks.length > 0 && micTracks.length > 0) {
      // due sorgenti audio: si mescolano in una sola traccia
      try {
        const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) throw new Error('no audio');
        this.ctx = new AC();
        const dest = this.ctx.createMediaStreamDestination();
        this.ctx.createMediaStreamSource(new MediaStream(systemTracks)).connect(dest);
        this.ctx.createMediaStreamSource(new MediaStream(micTracks)).connect(dest);
        audio = dest.stream.getAudioTracks();
      } catch {
        audio = systemTracks;
        this.notes.update((n) => [...n, this.i18n.t('srec.note.noMix')]);
      }
    }
    const out = new MediaStream([...display.getVideoTracks(), ...audio]);
    const choice = pickMime((m) => MediaRecorder.isTypeSupported(m));
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(out, { ...(choice ? { mimeType: choice.mime } : {}), videoBitsPerSecond: 3_000_000 });
    } catch {
      display.getTracks().forEach((t) => t.stop());
      micStream?.getTracks().forEach((t) => t.stop());
      void this.ctx?.close().catch(() => undefined);
      this.ctx = null;
      this.error.set('other');
      return;
    }
    this.revoke();
    this.take.set(null);
    this.display = display;
    this.micStream = micStream;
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
    // «Interrompi condivisione» del browser: si chiude anche la registrazione
    display.getVideoTracks()[0]?.addEventListener('ended', () => this.stop());
    const t = Date.now();
    this.now.set(t);
    this.clock.set(startClock(newClock(), t));
    rec.start(1000);
    this.state.set('recording');
    this.timer = setInterval(() => this.tick(), 200);
  }

  protected togglePause(): void {
    const rec = this.recorder;
    if (!rec) return;
    const t = Date.now();
    this.now.set(t);
    if (this.state() === 'recording') {
      rec.pause();
      this.clock.set(pauseClock(this.clock(), t));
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
    this.notes.set([]);
    const sup = this.support();
    this.error.set(sup === 'ok' ? null : sup);
    this.state.set('idle');
  }

  private tick(): void {
    const t = Date.now();
    this.now.set(t);
    if (elapsedMs(this.clock(), t) >= this.limit() * 60_000) {
      this.notes.update((n) => [...n, this.i18n.t('srec.limitReached', { n: this.limit() })]);
      this.stop();
    }
  }

  private finish(): void {
    const ms = elapsedMs(this.clock(), Date.now());
    const blob = new Blob(this.chunks, { type: this.mime || 'video/webm' });
    this.chunks = [];
    this.release();
    if (blob.size === 0) {
      this.error.set('empty');
      this.state.set('idle');
      return;
    }
    this.take.set({ url: URL.createObjectURL(blob), blob, ext: extForMime(this.mime), ms });
    this.state.set('done');
  }

  /** Ferma tutte le sorgenti (schermo, microfono, mixer) e il ciclo di controllo. */
  private release(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.display?.getTracks().forEach((t) => t.stop());
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.display = null;
    this.micStream = null;
    this.recorder = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private revoke(): void {
    const t = this.take();
    if (t) URL.revokeObjectURL(t.url);
  }

  protected download(): void {
    const t = this.take();
    if (t) saveBytes(t.blob, `${this.i18n.t('srec.file')}.${t.ext}`, t.blob.type);
  }
}
