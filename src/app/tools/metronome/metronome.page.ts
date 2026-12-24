// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MTN_DICTIONARIES } from './metronome.i18n';
import { SHARE_SCHEMA } from './metronome.share';
import {
  MAX_BEATS, MAX_BPM, MIN_BPM, SUBDIVISIONS, addTap, clampInt, collectClicks, nextLevel, parseAccents, resizeAccents, tapBpm,
  type Click, type Cursor, type Level, type Sound,
} from './metronome';

/** Ogni quanto si programmano i colpi e con quanto anticipo (secondi): di più se la scheda è nascosta. */
const TICK_MS = 25;
const HORIZON = 0.12;
const HIDDEN_HORIZON = 1.5;

const TONES: Record<Exclude<Sound, 'm'>, { hz: number; gain: number }> = {
  a: { hz: 1500, gain: 1 },
  n: { hz: 1000, gain: 0.7 },
  s: { hz: 800, gain: 0.3 },
};

@Component({
  selector: 'app-metronome',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './metronome.page.html',
  styleUrl: './metronome.page.scss',
})
export class MetronomePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly minBpm = MIN_BPM;
  protected readonly maxBpm = MAX_BPM;
  protected readonly beatOptions = Array.from({ length: MAX_BEATS }, (_, i) => i + 1);
  protected readonly subdivisions = SUBDIVISIONS;
  protected readonly steps = [-5, -1, 1, 5];

  protected readonly bpm = signal(100);
  protected readonly beats = signal(4);
  protected readonly sub = signal(1);
  protected readonly accents = signal<Level[]>(['a', 'n', 'n', 'n']);
  protected readonly volume = signal(60);
  protected readonly running = signal(false);
  protected readonly audioError = signal(false);
  /** Battito che sta suonando (-1 a metronomo fermo). */
  protected readonly active = signal(-1);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    bpm: this.bpm(),
    beats: this.beats(),
    sub: this.sub(),
    accents: this.accents().join(''),
    volume: this.volume(),
  });

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private cursor: Cursor = { time: 0, beat: 0, sub: 0 };
  /** Colpi programmati e non ancora mostrati. */
  private queue: Click[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private frame = 0;
  private taps: number[] = [];

  constructor() {
    this.i18n.register(MTN_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      void this.ctx?.close();
      this.ctx = null;
    });
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['bpm'] === 'number') this.setBpm(s['bpm']);
    if (typeof s['beats'] === 'number') this.setBeats(s['beats']);
    if (typeof s['sub'] === 'number') this.setSub(s['sub']);
    if (typeof s['accents'] === 'string') this.accents.set(parseAccents(s['accents'], this.beats()));
    if (typeof s['volume'] === 'number') this.setVolume(s['volume']);
  }

  protected setBpm(value: number): void {
    this.bpm.set(clampInt(value, MIN_BPM, MAX_BPM, this.bpm()));
  }

  /** Campo scritto a mano: il valore corretto torna nel campo anche quando il segnale non cambia. */
  protected onBpmField(field: HTMLInputElement): void {
    this.setBpm(field.value.trim() === '' ? Number.NaN : Number(field.value));
    field.value = String(this.bpm());
  }

  protected setBeats(value: number): void {
    this.beats.set(clampInt(value, 1, MAX_BEATS, this.beats()));
    this.accents.set(resizeAccents(this.accents(), this.beats()));
  }

  protected setSub(value: number): void {
    this.sub.set(clampInt(value, 1, 4, this.sub()));
  }

  protected setVolume(value: number): void {
    this.volume.set(clampInt(value, 0, 100, this.volume()));
    if (this.master) this.master.gain.value = this.volume() / 100;
  }

  protected cycleAccent(i: number): void {
    this.accents.update((a) => a.map((l, j) => (j === i ? nextLevel(l) : l)));
  }

  protected tap(): void {
    this.taps = addTap(this.taps, performance.now());
    const bpm = tapBpm(this.taps);
    if (bpm !== null) this.bpm.set(bpm);
  }

  protected toggle(): void {
    if (this.running()) this.stop();
    else this.start();
  }

  private start(): void {
    if (!this.browser) return;
    this.audioError.set(false);
    try {
      const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error('Web Audio assente');
      this.ctx ??= new AC();
      void this.ctx.resume();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume() / 100;
      this.master.connect(this.ctx.destination);
    } catch {
      this.audioError.set(true);
      return;
    }
    this.cursor = { time: this.ctx.currentTime + 0.08, beat: 0, sub: 0 };
    this.queue = [];
    this.running.set(true);
    this.schedule();
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    // scollegando il volume si zittiscono anche i colpi già programmati
    this.master?.disconnect();
    this.master = null;
    this.queue = [];
    this.active.set(-1);
    this.running.set(false);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const r = collectClicks(this.cursor, ctx.currentTime, document.hidden ? HIDDEN_HORIZON : HORIZON, {
      bpm: this.bpm(),
      beats: this.beats(),
      sub: this.sub(),
      accents: this.accents(),
    });
    this.cursor = r.cursor;
    for (const click of r.clicks) this.play(click);
    // a scheda nascosta l'animazione è ferma: la coda non deve crescere
    this.queue = [...this.queue, ...r.clicks].slice(-64);
  }

  private play(click: Click): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || click.sound === 'm') return;
    const tone = TONES[click.sound];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = tone.hz;
    gain.gain.setValueAtTime(0.0001, click.time);
    gain.gain.exponentialRampToValueAtTime(tone.gain, click.time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, click.time + 0.05);
    osc.connect(gain).connect(this.master);
    osc.onended = () => gain.disconnect();
    osc.start(click.time);
    osc.stop(click.time + 0.06);
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running()) return;
    while (this.queue.length > 0 && this.queue[0].time <= ctx.currentTime) this.active.set(this.queue.shift()!.beat);
    this.frame = requestAnimationFrame(() => this.draw());
  }
}
