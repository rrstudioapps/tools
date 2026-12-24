// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { encodeWav } from '../audio-trim-merge/audio-trim-merge';
import { TNG_DICTIONARIES } from './tone-generator.i18n';
import { SHARE_SCHEMA } from './tone-generator.share';
import {
  DEFAULT_VOLUME, MAX_HZ, MAX_SECONDS, MIN_HZ, MIN_SECONDS, NOISES, SAMPLE_RATE, WAVEFORMS, hzToSlider, loopableNoise,
  nearestNote, sliderToHz, sweepHz, synthNoise, synthTone, validHz, validSeconds,
  type Noise, type Sweep, type SweepCurve, type Waveform,
} from './tone-generator';

type Mode = 'tone' | 'sweep' | 'noise';

/** Rampa (secondi) per avvio, arresto e variazioni di volume. */
const RAMP = 0.02;
/** Lunghezza del rumore ripetuto in riproduzione. */
const NOISE_LOOP_SECONDS = 8;

@Component({
  selector: 'app-tone-generator',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tone-generator.page.html',
  styleUrl: './tone-generator.page.scss',
})
export class ToneGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly waveforms = WAVEFORMS;
  protected readonly noises = NOISES;
  protected readonly limits = { min: MIN_HZ, max: MAX_HZ, smin: MIN_SECONDS, smax: MAX_SECONDS };

  protected readonly mode = signal<Mode>('tone');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'tone', label: this.i18n.t('tng.mode.tone') },
    { value: 'sweep', label: this.i18n.t('tng.mode.sweep') },
    { value: 'noise', label: this.i18n.t('tng.mode.noise') },
  ]);
  protected readonly freqText = signal('440');
  protected readonly wave = signal<Waveform>('sine');
  protected readonly fromText = signal('20');
  protected readonly toText = signal('20000');
  protected readonly sweepText = signal('10');
  protected readonly curve = signal<SweepCurve>('log');
  protected readonly noise = signal<Noise>('white');
  protected readonly lengthText = signal('5');
  protected readonly volume = signal(DEFAULT_VOLUME);
  protected readonly playing = signal(false);
  protected readonly audioError = signal(false);

  private readonly freq = computed(() => this.hz(this.freqText()));
  private readonly from = computed(() => this.hz(this.fromText()));
  private readonly to = computed(() => this.hz(this.toText()));
  private readonly sweepSeconds = computed(() => this.seconds(this.sweepText()));
  private readonly lengthSeconds = computed(() => this.seconds(this.lengthText()));

  protected readonly freqError = computed(() => this.freq() === null);
  protected readonly fromError = computed(() => this.from() === null);
  protected readonly toError = computed(() => this.to() === null);
  protected readonly sweepError = computed(() => this.sweepSeconds() === null);
  protected readonly lengthError = computed(() => this.lengthSeconds() === null);

  private readonly sweep = computed<Sweep | null>(() => {
    const from = this.from();
    const to = this.to();
    const seconds = this.sweepSeconds();
    return from !== null && to !== null && seconds !== null ? { from, to, seconds, curve: this.curve() } : null;
  });

  /** Si può ascoltare con le impostazioni attuali. */
  protected readonly canPlay = computed(() => (this.mode() === 'tone' ? this.freq() !== null : this.mode() === 'sweep' ? this.sweep() !== null : true));
  /** Per il file serve anche la durata (nella spazzata è la sua). */
  protected readonly canSave = computed(() => this.canPlay() && (this.mode() === 'sweep' || this.lengthSeconds() !== null));

  protected readonly slider = computed(() => hzToSlider(this.freq() ?? MIN_HZ));
  protected readonly hzLabel = computed(() => `${formatNumber(this.freq() ?? MIN_HZ, this.i18n.lang(), 2)} Hz`);
  protected readonly note = computed(() => {
    const f = this.freq();
    if (f === null) return '';
    const n = nearestNote(f, this.i18n.lang());
    return this.i18n.t('tng.note', { note: n.name, cents: n.cents > 0 ? `+${n.cents}` : String(n.cents) });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    freq: this.freqText().slice(0, 12),
    wave: this.wave(),
    from: this.fromText().slice(0, 12),
    to: this.toText().slice(0, 12),
    sweep: this.sweepText().slice(0, 6),
    curve: this.curve(),
    noise: this.noise(),
    length: this.lengthText().slice(0, 6),
  });

  private ctx: AudioContext | null = null;
  private source: OscillatorNode | AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;

  constructor() {
    this.i18n.register(TNG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      void this.ctx?.close();
      this.ctx = null;
    });
  }

  private hz(text: string): number | null {
    const v = parseDecimal(text, this.i18n.lang());
    return validHz(v) ? v : null;
  }

  private seconds(text: string): number | null {
    const v = parseDecimal(text, this.i18n.lang());
    return validSeconds(v) ? v : null;
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    this.stop();
    const mode = s['mode'];
    if (mode === 'tone' || mode === 'sweep' || mode === 'noise') this.mode.set(mode);
    const texts = { freq: this.freqText, from: this.fromText, to: this.toText, sweep: this.sweepText, length: this.lengthText };
    for (const [key, target] of Object.entries(texts)) {
      const v = s[key];
      if (typeof v === 'string') target.set(v);
    }
    const wave = WAVEFORMS.find((w) => w === s['wave']);
    if (wave) this.wave.set(wave);
    const noise = NOISES.find((n) => n === s['noise']);
    if (noise) this.noise.set(noise);
    if (s['curve'] === 'log' || s['curve'] === 'linear') this.curve.set(s['curve']);
  }

  protected setMode(mode: Mode): void {
    this.stop();
    this.mode.set(mode);
  }

  protected setFreq(text: string): void {
    this.freqText.set(text);
    const f = this.freq();
    if (f !== null && this.ctx && this.source && 'frequency' in this.source) this.source.frequency.setTargetAtTime(f, this.ctx.currentTime, RAMP);
  }

  protected onSlider(pos: number): void {
    this.setFreq(formatNumber(sliderToHz(pos), this.i18n.lang(), 1).replace(this.i18n.lang() === 'it' ? /\./g : /,/g, ''));
  }

  protected setWave(wave: Waveform): void {
    this.wave.set(wave);
    // la spazzata in corso va riavviata: il tono fisso cambia al volo
    if (this.mode() === 'sweep') this.stop();
    else if (this.source && 'frequency' in this.source) this.source.type = wave;
  }

  protected setNoise(noise: Noise): void {
    this.noise.set(noise);
    if (this.playing()) this.start();
  }

  protected setVolume(value: number): void {
    this.volume.set(Math.min(100, Math.max(0, Math.round(value) || 0)));
    if (this.ctx && this.gain) this.gain.gain.setTargetAtTime(this.volume() / 100, this.ctx.currentTime, RAMP);
  }

  protected toggle(): void {
    if (this.playing()) this.stop();
    else this.start();
  }

  private start(): void {
    if (!this.browser || !this.canPlay()) return;
    this.stop();
    this.audioError.set(false);
    try {
      const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error('Web Audio assente');
      this.ctx ??= new AC();
      const ctx = this.ctx;
      void ctx.resume();
      const t0 = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(this.volume() / 100, t0 + RAMP);
      gain.connect(ctx.destination);
      const source = this.createSource(ctx, t0);
      source.connect(gain);
      source.onended = () => {
        // fine naturale della spazzata (gli arresti a mano tolgono prima il gestore)
        gain.disconnect();
        this.source = null;
        this.gain = null;
        this.playing.set(false);
      };
      source.start(t0);
      const sweep = this.sweep();
      if (this.mode() === 'sweep' && sweep) source.stop(t0 + sweep.seconds);
      this.source = source;
      this.gain = gain;
      this.playing.set(true);
    } catch {
      this.audioError.set(true);
    }
  }

  private createSource(ctx: AudioContext, t0: number): OscillatorNode | AudioBufferSourceNode {
    if (this.mode() === 'noise') {
      const rate = ctx.sampleRate;
      const data = loopableNoise(this.noise(), NOISE_LOOP_SECONDS * rate, Math.round(rate / 20));
      const buffer = ctx.createBuffer(1, data.length, rate);
      buffer.getChannelData(0).set(data);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      return node;
    }
    const osc = ctx.createOscillator();
    osc.type = this.wave();
    const sweep = this.sweep();
    if (this.mode() === 'sweep' && sweep) {
      osc.frequency.setValueAtTime(sweep.from, t0);
      if (sweep.curve === 'log') osc.frequency.exponentialRampToValueAtTime(sweep.to, t0 + sweep.seconds);
      else osc.frequency.linearRampToValueAtTime(sweep.to, t0 + sweep.seconds);
    } else osc.frequency.value = this.freq() ?? MIN_HZ;
    return osc;
  }

  private stop(): void {
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;
    this.playing.set(false);
    if (!source || !gain || !this.ctx) return;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, RAMP / 4);
    source.onended = () => gain.disconnect();
    source.stop(t + RAMP);
  }

  protected download(): void {
    if (!this.browser || !this.canSave()) return;
    const amp = this.volume() / 100;
    const mode = this.mode();
    const en = this.i18n.lang() === 'en';
    let samples: Float32Array;
    let name: string;
    if (mode === 'noise') {
      samples = synthNoise(this.noise(), this.lengthSeconds()!, amp);
      name = en ? `${this.noise()}-noise` : `rumore-${{ white: 'bianco', pink: 'rosa', brown: 'marrone' }[this.noise()]}`;
    } else if (mode === 'sweep') {
      const sweep = this.sweep()!;
      samples = synthTone(this.wave(), (t) => sweepHz(sweep, t), sweep.seconds, amp);
      name = `${en ? 'sweep' : 'spazzata'}-${sweep.from}-${sweep.to}hz`;
    } else {
      const f = this.freq()!;
      samples = synthTone(this.wave(), () => f, this.lengthSeconds()!, amp);
      name = `${en ? 'tone' : 'tono'}-${f}hz`;
    }
    saveBytes(encodeWav([samples], SAMPLE_RATE), `${name}.wav`, 'audio/wav');
  }
}
