// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatNumber } from '../../shared/decimal';
import { SHARE_SCHEMA } from './instrument-tuner.share';
import { TUN_DICTIONARIES } from './instrument-tuner.i18n';
import {
  A4_DEFAULT, A4_MAX, A4_MIN, INSTRUMENTS, TONE_MAX_MIDI, TONE_MIN_MIDI, TUNINGS, analyzeFrequency, bufferSize, clampA4,
  detectPitch, median, midiToFreq, noteName, pushReading, searchRange, type Instrument,
} from './instrument-tuner';

type ErrKind = 'denied' | 'notfound' | 'busy' | 'other' | 'unsupported' | 'audio';

/** Intervallo fra due analisi (ms) e letture vuote dopo cui la nota sparisce. */
const TICK_MS = 100;
const SILENT_TICKS = 15;

@Component({
  selector: 'app-instrument-tuner',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './instrument-tuner.page.html',
  styleUrl: './instrument-tuner.page.scss',
})
export class InstrumentTunerPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly instruments = INSTRUMENTS;
  protected readonly a4Min = A4_MIN;
  protected readonly a4Max = A4_MAX;
  protected readonly instrument = signal<Instrument>('guitar');
  protected readonly a4 = signal(A4_DEFAULT);
  /** Corda scelta a mano (numero MIDI), `null` = automatica. */
  protected readonly locked = signal<number | null>(null);
  protected readonly listening = signal(false);
  protected readonly asking = signal(false);
  protected readonly error = signal<ErrKind | null>(null);
  protected readonly freq = signal<number | null>(null);
  /** Nota del tono di riferimento in riproduzione (MIDI). */
  protected readonly playing = signal<number | null>(null);
  protected readonly toneNote = signal(69);

  protected readonly strings = computed(() => {
    const inst = this.instrument();
    return inst === 'chromatic' ? [] : TUNINGS[inst].map((m) => this.describe(m));
  });
  protected readonly toneNotes = computed(() =>
    Array.from({ length: TONE_MAX_MIDI - TONE_MIN_MIDI + 1 }, (_, i) => this.describe(TONE_MIN_MIDI + i)),
  );

  protected readonly view = computed(() => {
    const f = this.freq();
    if (f === null) return null;
    const r = analyzeFrequency(f, this.instrument(), this.a4(), this.locked());
    const lang = this.i18n.lang();
    const cents = Math.round(r.cents) || 0; // niente «-0»
    return {
      note: noteName(r.midi, lang),
      state: r.state,
      cents: (cents > 0 ? '+' : '') + formatNumber(cents, lang, 0),
      freq: this.hz(r.freq),
      target: this.hz(r.target),
      // l'indicatore copre da -50 a +50 cent
      position: 50 + Math.max(-50, Math.min(50, r.cents)),
    };
  });

  /** Testo annunciato: cambia solo quando cambiano nota o giudizio, non a ogni lettura. */
  protected readonly status = computed(() => {
    const v = this.view();
    if (v) return this.i18n.t('tun.status', { note: v.note, state: this.i18n.t('tun.state.' + v.state) });
    return this.i18n.t(this.listening() ? 'tun.listening' : 'tun.idle');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ instrument: this.instrument(), a4: this.a4() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['instrument'] === 'string') this.setInstrument(s['instrument']);
    if (typeof s['a4'] === 'number') this.setA4(String(s['a4']));
  }

  private stream: MediaStream | null = null;
  private micContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private history: number[] = [];
  private silent = 0;
  private toneContext: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private destroyed = false;

  constructor() {
    this.i18n.register(TUN_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopMic();
      this.stopTone();
      void this.toneContext?.close();
    });
  }

  protected setInstrument(value: string): void {
    if (!(INSTRUMENTS as readonly string[]).includes(value)) return;
    this.instrument.set(value as Instrument);
    this.locked.set(null);
    this.stopTone();
    this.resetReading();
    this.configureAnalyser();
  }

  protected setA4(raw: string): void {
    this.a4.set(clampA4(raw.trim() === '' ? Number.NaN : Number(raw)));
    const note = this.playing();
    if (note !== null) this.oscillator?.frequency.setValueAtTime(midiToFreq(note, this.a4()), this.toneContext?.currentTime ?? 0);
  }

  protected setLocked(raw: string): void {
    this.locked.set(raw === '' ? null : Number(raw));
  }

  // --- microfono ------------------------------------------------------------------------------------------------

  protected async toggleMic(): Promise<void> {
    if (this.listening()) {
      this.stopMic();
      return;
    }
    if (!this.browser || this.asking()) return;
    this.error.set(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      this.error.set('unsupported');
      return;
    }
    this.asking.set(true);
    let stream: MediaStream;
    try {
      // le correzioni per la voce altererebbero il suono dello strumento
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      const name = (e as { name?: string } | null)?.name;
      this.error.set(
        name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'notfound' : name === 'NotReadableError' ? 'busy' : 'other',
      );
      return;
    } finally {
      this.asking.set(false);
    }
    // pagina lasciata mentre il browser chiedeva il permesso: il microfono non deve restare acceso
    if (this.destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    try {
      this.micContext = new AudioContext();
      this.analyser = this.micContext.createAnalyser();
      this.configureAnalyser();
      this.micContext.createMediaStreamSource(stream).connect(this.analyser);
      void this.micContext.resume();
    } catch {
      this.stopMic();
      this.error.set('other');
      return;
    }
    // microfono scollegato o permesso tolto durante l'ascolto
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (this.stream !== stream) return;
      this.stopMic();
      this.error.set('busy');
    });
    this.listening.set(true);
    this.timer = setInterval(() => this.analyze(), TICK_MS);
  }

  private configureAnalyser(): void {
    if (!this.analyser || !this.micContext) return;
    const size = bufferSize(this.micContext.sampleRate, searchRange(this.instrument(), this.a4()).min);
    this.analyser.fftSize = size;
    this.samples = new Float32Array(size);
  }

  private analyze(): void {
    if (!this.analyser || !this.samples || !this.micContext) return;
    this.analyser.getFloatTimeDomainData(this.samples);
    const range = searchRange(this.instrument(), this.a4());
    const pitch = detectPitch(this.samples, this.micContext.sampleRate, range.min, range.max);
    if (pitch) {
      this.silent = 0;
      this.history = pushReading(this.history, pitch.freq);
      this.freq.set(median(this.history));
    } else if (++this.silent >= SILENT_TICKS) {
      this.resetReading();
    }
  }

  private resetReading(): void {
    this.history = [];
    this.silent = 0;
    this.freq.set(null);
  }

  private stopMic(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.micContext?.close();
    this.micContext = null;
    this.analyser = null;
    this.samples = null;
    this.listening.set(false);
    this.resetReading();
  }

  // --- toni di riferimento --------------------------------------------------------------------------------------

  protected toggleTone(midi: number): void {
    if (this.playing() === midi) {
      this.stopTone();
      return;
    }
    if (!this.browser) return;
    this.stopTone();
    try {
      const ctx = (this.toneContext ??= new AudioContext());
      void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      // l'onda triangolare ha armoniche che rendono udibili le note gravi anche sugli altoparlanti piccoli
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(midi, this.a4());
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.03);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      this.oscillator = osc;
      this.playing.set(midi);
    } catch {
      this.error.set('audio');
    }
  }

  protected setToneNote(raw: string): void {
    this.toneNote.set(Number(raw));
    if (this.playing() !== null) {
      this.stopTone();
      this.toggleTone(this.toneNote());
    }
  }

  private stopTone(): void {
    this.oscillator?.stop();
    this.oscillator?.disconnect();
    this.oscillator = null;
    this.playing.set(null);
  }

  private describe(midi: number): { midi: number; name: string; freq: string } {
    return { midi, name: noteName(midi, this.i18n.lang()), freq: this.hz(midiToFreq(midi, this.a4())) };
  }

  private hz(f: number): string {
    return formatNumber(Math.round(f * 10) / 10, this.i18n.lang(), 1);
  }
}
