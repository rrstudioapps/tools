// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChildren } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './audio-trim-merge.share';
import { AUD_DICTIONARIES } from './audio-trim-merge.i18n';
import {
  DEFAULT_RATE, MAX_FILES, MAX_FILE_BYTES, MAX_LOADED_SECONDS, MAX_OUTPUT_SECONDS, applyFade, computePeaks, durationOf, encodeWav,
  formatTime, mergeClips, normalizePeak, parseTime, readWavSampleRate, sliceChannels, trimRange, wavSize, type Pcm,
} from './audio-trim-merge';

type Channels = 'stereo' | 'mono';

interface Clip {
  id: number;
  name: string;
  pcm: Pcm;
  duration: number;
  peaks: Float32Array;
  startText: string;
  endText: string;
}

interface Result {
  url: string;
  bytes: Uint8Array;
  seconds: number;
  rate: number;
  channels: number;
}

const WAVE_W = 640;
const WAVE_H = 72;
const MAX_FADE = 60;
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

@Component({
  selector: 'app-audio-trim-merge',
  imports: [ShareLink, PrivacyNote, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audio-trim-merge.page.html',
  styleUrl: './audio-trim-merge.page.scss',
})
export class AudioTrimMergePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxFiles = MAX_FILES;
  protected readonly maxFileMb = MAX_FILE_BYTES / 1024 / 1024;
  protected readonly maxLoadedMin = MAX_LOADED_SECONDS / 60;
  protected readonly maxOutMin = MAX_OUTPUT_SECONDS / 60;
  protected readonly waveW = WAVE_W;
  protected readonly waveH = WAVE_H;

  protected readonly clips = signal<Clip[]>([]);
  protected readonly loadErrors = signal<string[]>([]);
  protected readonly loading = signal(false);
  protected readonly playingId = signal<number | null>(null);

  protected readonly channels = signal<Channels>('stereo');
  protected readonly channelOptions = computed<SegmentOption<Channels>[]>(() => [
    { value: 'stereo', label: this.i18n.t('aud.ch.stereo') },
    { value: 'mono', label: this.i18n.t('aud.ch.mono') },
  ]);
  protected readonly fadeIn = signal('0');
  protected readonly fadeOut = signal('0');
  protected readonly normalize = signal(false);

  protected readonly busy = signal(false);
  protected readonly result = signal<Result | null>(null);
  protected readonly buildError = signal('');

  /** Intervallo di ogni pezzo in secondi e campioni; null se i tempi non sono validi. */
  protected readonly ranges = computed(() =>
    this.clips().map((c) => {
      const start = parseTime(c.startText);
      const end = parseTime(c.endText);
      if (start === null || end === null) return null;
      const r = trimRange(c.pcm.sampleRate, c.pcm.channels[0].length, start, end);
      return r ? { ...r, start, end: Math.min(end, c.duration), seconds: (r.to - r.from) / c.pcm.sampleRate } : null;
    }),
  );
  protected readonly allValid = computed(() => this.clips().length > 0 && this.ranges().every((r) => r !== null));
  protected readonly outSeconds = computed(() => this.ranges().reduce((n, r) => n + (r?.seconds ?? 0), 0));
  protected readonly tooLong = computed(() => this.outSeconds() > MAX_OUTPUT_SECONDS);
  protected readonly fadeValid = computed(() => this.fadeSeconds(this.fadeIn()) !== null && this.fadeSeconds(this.fadeOut()) !== null);
  protected readonly estimatedSize = computed(() => {
    const first = this.clips()[0];
    if (!first) return '';
    const n = Math.round(this.outSeconds() * first.pcm.sampleRate);
    return this.fmtMb(wavSize(n, this.channels() === 'mono' ? 1 : 2));
  });
  protected readonly resultSize = computed(() => this.fmtMb(this.result()?.bytes.length ?? 0));
  protected readonly resultTime = computed(() => formatTime(this.result()?.seconds ?? 0));
  protected readonly loadedSeconds = computed(() => this.clips().reduce((n, c) => n + c.duration, 0));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    channels: this.channels(),
    fadeIn: this.fadeIn().slice(0, 8),
    fadeOut: this.fadeOut().slice(0, 8),
    normalize: this.normalize(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['channels'] === 'stereo' || s['channels'] === 'mono') this.channels.set(s['channels']);
    if (typeof s['fadeIn'] === 'string') this.fadeIn.set(s['fadeIn']);
    if (typeof s['fadeOut'] === 'string') this.fadeOut.set(s['fadeOut']);
    if (typeof s['normalize'] === 'boolean') this.normalize.set(s['normalize']);
  }

  private nextId = 1;
  private audio: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('wave');

  constructor() {
    this.i18n.register(AUD_DICTIONARIES);
    // Ridisegna le forme d'onda quando cambiano i pezzi o gli intervalli
    effect(() => {
      const clips = this.clips();
      const ranges = this.ranges();
      const els = this.canvases();
      if (!this.browser) return;
      for (const el of els) {
        const i = Number(el.nativeElement.dataset['index']);
        if (clips[i]) this.drawWave(el.nativeElement, clips[i], ranges[i]);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopPlayback();
      this.revokeResult();
      void this.audio?.close();
    });
  }

  // --- caricamento ----------------------------------------------------------------------------------------------

  protected async onFiles(files: File[]): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.loadErrors.set([]);
    const errors: string[] = [];
    const err = (name: string, key: string, p: Record<string, string | number> = {}): void => {
      errors.push(`${name}: ${this.i18n.t('aud.err.' + key, p)}`);
    };
    for (const file of files) {
      if (this.clips().length >= MAX_FILES) {
        err(file.name, 'maxFiles', { n: MAX_FILES });
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        err(file.name, 'fileTooBig', { max: this.maxFileMb });
        continue;
      }
      try {
        const clip = await this.decode(file);
        if (this.loadedSeconds() + clip.duration > MAX_LOADED_SECONDS) {
          err(file.name, 'loadedTooLong', { min: this.maxLoadedMin });
          continue;
        }
        this.clips.update((l) => [...l, clip]);
        this.result.set(null);
        this.revokeResult();
      } catch {
        err(file.name, 'decode');
      }
    }
    this.loadErrors.set(errors);
    this.loading.set(false);
  }

  /** Decodifica con Web Audio. Per i WAV si usa la frequenza del file; per gli altri formati quella predefinita (il browser ricampiona). */
  private async decode(file: File): Promise<Clip> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const rate = readWavSampleRate(bytes) ?? DEFAULT_RATE;
    const Ctx = globalThis.OfflineAudioContext ?? (globalThis as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Ctx) throw new Error('no web audio');
    const buf = await new Ctx(1, 1, rate).decodeAudioData(bytes.buffer as ArrayBuffer);
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    if (channels.length === 0 || buf.length === 0) throw new Error('empty');
    const pcm: Pcm = { sampleRate: buf.sampleRate, channels };
    const duration = durationOf(pcm);
    return { id: this.nextId++, name: file.name, pcm, duration, peaks: computePeaks(channels, WAVE_W), startText: '0', endText: formatTime(duration) };
  }

  // --- elenco ---------------------------------------------------------------------------------------------------

  protected setTime(id: number, which: 'startText' | 'endText', value: string): void {
    this.clips.update((l) => l.map((c) => (c.id === id ? { ...c, [which]: value } : c)));
    this.invalidate();
  }

  protected move(index: number, delta: -1 | 1): void {
    const l = [...this.clips()];
    const j = index + delta;
    if (j < 0 || j >= l.length) return;
    [l[index], l[j]] = [l[j], l[index]];
    this.clips.set(l);
    this.invalidate();
  }

  protected remove(id: number): void {
    if (this.playingId() === id) this.stopPlayback();
    this.clips.update((l) => l.filter((c) => c.id !== id));
    this.invalidate();
  }

  protected clear(): void {
    this.stopPlayback();
    this.clips.set([]);
    this.loadErrors.set([]);
    this.invalidate();
  }

  protected setFade(which: 'in' | 'out', value: string): void {
    (which === 'in' ? this.fadeIn : this.fadeOut).set(value);
    this.invalidate();
  }

  protected invalidate(): void {
    this.buildError.set('');
    if (this.result()) {
      this.revokeResult();
      this.result.set(null);
    }
  }

  // --- anteprima ------------------------------------------------------------------------------------------------

  protected togglePlay(index: number): void {
    const clip = this.clips()[index];
    const r = this.ranges()[index];
    if (!clip || !r) return;
    if (this.playingId() === clip.id) {
      this.stopPlayback();
      return;
    }
    this.stopPlayback();
    try {
      const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.audio ??= new AC();
      void this.audio.resume();
      const part = sliceChannels(clip.pcm.channels, r.from, r.to);
      const buf = this.audio.createBuffer(part.length, part[0].length, clip.pcm.sampleRate);
      part.forEach((ch, i) => buf.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
      const src = this.audio.createBufferSource();
      src.buffer = buf;
      src.connect(this.audio.destination);
      src.onended = () => {
        if (this.source === src) {
          this.source = null;
          this.playingId.set(null);
        }
      };
      this.source = src;
      this.playingId.set(clip.id);
      src.start();
    } catch {
      this.playingId.set(null);
    }
  }

  private stopPlayback(): void {
    const s = this.source;
    this.source = null;
    this.playingId.set(null);
    try {
      s?.stop();
    } catch {
      /* già fermo */
    }
  }

  // --- creazione del WAV ----------------------------------------------------------------------------------------

  private fadeSeconds(text: string): number | null {
    const v = parseTime(text.trim() === '' ? '0' : text);
    return v !== null && v <= MAX_FADE ? v : null;
  }

  /** Taglia, unisce, applica fade e normalizzazione e scrive il WAV, cedendo il turno al browser fra un passaggio e l'altro. */
  protected async build(): Promise<void> {
    const ranges = this.ranges();
    const fin = this.fadeSeconds(this.fadeIn());
    const fout = this.fadeSeconds(this.fadeOut());
    if (this.busy() || !this.allValid() || this.tooLong() || fin === null || fout === null) return;
    this.stopPlayback();
    this.busy.set(true);
    this.buildError.set('');
    this.revokeResult();
    this.result.set(null);
    try {
      await tick();
      const parts: Pcm[] = this.clips().map((c, i) => {
        const r = ranges[i]!;
        return { sampleRate: c.pcm.sampleRate, channels: sliceChannels(c.pcm.channels, r.from, r.to) };
      });
      await tick();
      const merged = mergeClips(parts, this.channels() === 'mono' ? 1 : 2);
      await tick();
      applyFade(merged, fin, fout);
      if (this.normalize()) normalizePeak(merged.channels);
      await tick();
      const bytes = encodeWav(merged.channels, merged.sampleRate);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'audio/wav' }));
      this.result.set({ url, bytes, seconds: durationOf(merged), rate: merged.sampleRate, channels: merged.channels.length });
    } catch {
      this.buildError.set(this.i18n.t('aud.err.build'));
    } finally {
      this.busy.set(false);
    }
  }

  protected download(): void {
    const r = this.result();
    if (r) saveBytes(r.bytes, this.clips().length > 1 ? 'merged.wav' : 'trimmed.wav', 'audio/wav');
  }

  private revokeResult(): void {
    const r = this.result();
    if (r) URL.revokeObjectURL(r.url);
  }

  // --- utilità --------------------------------------------------------------------------------------------------

  protected fmtTime(sec: number): string {
    return formatTime(sec);
  }

  protected fmtRate(hz: number): string {
    return `${(hz / 1000).toLocaleString(this.i18n.locale(), { maximumFractionDigits: 1 })} kHz`;
  }

  private fmtMb(n: number): string {
    return n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
  }

  private drawWave(canvas: HTMLCanvasElement, clip: Clip, range: { start: number; end: number } | null): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const color = getComputedStyle(canvas).color;
    ctx.clearRect(0, 0, w, h);
    const x0 = range ? (range.start / clip.duration) * w : 0;
    const x1 = range ? (range.end / clip.duration) * w : 0;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.12;
    ctx.fillRect(x0, 0, Math.max(0, x1 - x0), h);
    for (let x = 0; x < clip.peaks.length; x++) {
      const bar = Math.max(1, clip.peaks[x] * (h - 4));
      ctx.globalAlpha = x >= x0 && x < x1 ? 1 : 0.3;
      ctx.fillRect(x, (h - bar) / 2, 1, bar);
    }
    ctx.globalAlpha = 1;
  }
}
