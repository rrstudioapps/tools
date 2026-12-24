// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CHORDS, CHORD_IDS, FRETS, KEYS, ROOT_IDS, SCALES, SCALE_IDS, STRINGS, diatonicTriads, midiFrequency, noteName, parseNotes,
  pitchClass, recognize, rootMidi, rootNote, tones, type ChordId, type Notation, type Note, type RootId, type ScaleId, type Tone,
} from './chord-scale-finder';
import { SHARE_SCHEMA } from './chord-scale-finder.share';
import { CSF_DICTIONARIES } from './chord-scale-finder.i18n';

type Mode = 'chord' | 'scale' | 'find';

/** Note della tastiera dei pulsanti (con i diesis). */
const CHROMATIC: readonly Note[] = [
  [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0],
].map(([letter, acc]) => ({ letter, acc }));

const WHITE = 24;
const FRET = 42;
const STRING_GAP = 24;

@Component({
  selector: 'app-chord-scale-finder',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chord-scale-finder.page.html',
  styleUrl: './chord-scale-finder.page.scss',
})
export class ChordScaleFinderPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly roots = ROOT_IDS;
  protected readonly chordIds = CHORD_IDS;
  protected readonly scaleIds = SCALE_IDS;

  protected readonly mode = signal<Mode>('chord');
  protected readonly root = signal<RootId>('C');
  protected readonly chord = signal<ChordId>('maj');
  protected readonly scale = signal<ScaleId>('major');
  protected readonly notesText = signal('');
  /** null = segue la lingua della pagina. */
  private readonly chosen = signal<Notation | null>(null);
  protected readonly notation = computed<Notation>(() => this.chosen() ?? this.i18n.lang());

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'chord', label: this.i18n.t('csf.mode.chord') },
    { value: 'scale', label: this.i18n.t('csf.mode.scale') },
    { value: 'find', label: this.i18n.t('csf.mode.find') },
  ]);
  protected readonly notations = computed<SegmentOption<Notation>[]>(() => [
    { value: 'it', label: 'Do Re Mi' },
    { value: 'en', label: 'C D E' },
  ]);

  private readonly parsed = computed(() => parseNotes(this.notesText()));
  protected readonly bad = computed(() => this.parsed().bad);
  protected readonly matches = computed(() =>
    recognize(this.parsed().notes).map((m) => ({
      ...m,
      label: this.name(m.root) + CHORDS[m.chord].suffix + (m.bass ? '/' + this.name(m.bass) : ''),
      notes: m.tones.map((t) => this.name(t.note)).join(' '),
    })),
  );
  protected readonly toggles = computed(() => {
    const on = new Set(this.parsed().notes.map(pitchClass));
    return CHROMATIC.map((n) => ({ note: n, label: this.name(n), on: on.has(pitchClass(n)) }));
  });

  /** Note mostrate sugli strumenti, dal basso verso l'alto. */
  private readonly shown = computed<{ tones: Tone[]; midis: number[] }>(() => {
    if (this.mode() === 'find') {
      const m = this.matches()[0];
      const notes = this.parsed().notes;
      if (!m && notes.length === 0) return { tones: [], midis: [] };
      const bass = m?.bass ?? m?.root ?? notes[0];
      const pool: Tone[] = m ? m.tones : notes.map((note) => ({ note, degree: '', semitones: 0 }));
      const above = (n: Note) => (pitchClass(n) - pitchClass(bass) + 12) % 12;
      const sorted = [...new Map(pool.map((t) => [pitchClass(t.note), t])).values()].sort((a, b) => above(a.note) - above(b.note));
      return { tones: sorted, midis: sorted.map((t) => rootMidi(bass) + above(t.note)) };
    }
    const root = rootNote(this.root());
    const list = tones(root, this.mode() === 'chord' ? CHORDS[this.chord()].steps : SCALES[this.scale()]);
    return { tones: list, midis: list.map((t) => rootMidi(root) + t.semitones) };
  });

  protected readonly title = computed(() => {
    if (this.mode() === 'find') return this.matches()[0]?.label ?? '';
    const root = this.name(rootNote(this.root()));
    return this.mode() === 'chord' ? root + CHORDS[this.chord()].suffix : `${root} ${this.i18n.t('csf.scale.' + this.scale())}`;
  });
  protected readonly toneRows = computed(() => this.shown().tones.map((t) => ({ name: this.name(t.note), degree: t.degree })));
  protected readonly noteList = computed(() => this.toneRows().map((t) => t.name).join(' '));
  protected readonly triads = computed(() =>
    this.mode() === 'scale'
      ? diatonicTriads(this.shown().tones).map((t) => ({ roman: t.roman, label: this.name(t.root) + CHORDS[t.chord].suffix }))
      : [],
  );

  // --- tastiera di pianoforte ------------------------------------------------------------------------------------
  protected readonly pianoWidth = KEYS.filter((k) => !k.black).length * WHITE;
  protected readonly keys = computed(() => {
    const { tones: list, midis } = this.shown();
    const marks = new Map(midis.map((m, i) => [m, this.name(list[i].note)]));
    const root = midis[0];
    const all = KEYS.map((k) => {
      const width = k.black ? WHITE * 0.64 : WHITE;
      const x = k.x * WHITE;
      return { ...k, px: x, width, height: k.black ? 68 : 112, cx: x + width / 2, cy: k.black ? 56 : 96, label: marks.get(k.midi) ?? '', root: k.midi === root };
    });
    // i tasti neri si disegnano sopra i bianchi
    return all.sort((a, b) => Number(a.black) - Number(b.black));
  });

  // --- manico di chitarra ----------------------------------------------------------------------------------------
  protected readonly neckWidth = (FRETS + 1) * FRET;
  protected readonly neckHeight = STRINGS.length * STRING_GAP + 18;
  protected readonly fretLines = Array.from({ length: FRETS + 1 }, (_, i) => (i + 1) * FRET);
  protected readonly fretNumbers = Array.from({ length: FRETS + 1 }, (_, i) => ({ n: i, x: i * FRET + FRET / 2 }));
  protected readonly stringLines = STRINGS.map((_, i) => i * STRING_GAP + STRING_GAP / 2);
  protected readonly dots = computed(() => {
    const list = this.shown().tones;
    const names = new Map(list.map((t) => [pitchClass(t.note), this.name(t.note)]));
    const rootPc = list.length ? pitchClass(this.mode() === 'find' ? (this.matches()[0]?.root ?? list[0].note) : rootNote(this.root())) : -1;
    return STRINGS.flatMap((open, s) =>
      Array.from({ length: FRETS + 1 }, (_, f) => {
        const pc = (open + f) % 12;
        return { id: `${s}-${f}`, x: f * FRET + FRET / 2, y: s * STRING_GAP + STRING_GAP / 2, label: names.get(pc) ?? '', root: pc === rootPc };
      }).filter((d) => d.label),
    );
  });

  // --- stato condiviso -------------------------------------------------------------------------------------------
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    root: this.root(),
    chord: this.chord(),
    scale: this.scale(),
    notes: this.notesText().slice(0, 100),
    notation: this.notation(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{ mode: Mode; root: RootId; chord: ChordId; scale: ScaleId; notes: string; notation: Notation }>;
    if (s.mode) this.mode.set(s.mode);
    if (s.root) this.root.set(s.root);
    if (s.chord) this.chord.set(s.chord);
    if (s.scale) this.scale.set(s.scale);
    if (s.notes !== undefined) this.notesText.set(s.notes);
    if (s.notation) this.chosen.set(s.notation);
  }

  private audio: AudioContext | null = null;
  private playing: OscillatorNode[] = [];

  constructor() {
    this.i18n.register(CSF_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      void this.audio?.close();
      this.audio = null;
    });
  }

  protected setNotation(n: Notation): void {
    this.chosen.set(n);
  }

  protected rootLabel(id: RootId): string {
    return this.name(rootNote(id));
  }

  protected toggleNote(note: Note): void {
    const pc = pitchClass(note);
    const { notes } = this.parsed();
    const next = notes.some((n) => pitchClass(n) === pc) ? notes.filter((n) => pitchClass(n) !== pc) : [...notes, note];
    this.notesText.set(next.map((n) => this.name(n).replace(/♯/g, '#').replace(/♭/g, 'b')).join(' '));
  }

  /** `together`: tutte le note insieme; altrimenti una dopo l'altra (le scale finiscono sull'ottava). */
  protected play(together: boolean): void {
    if (!this.browser) return;
    let midis = this.shown().midis;
    if (midis.length === 0) return;
    if (this.mode() === 'scale') midis = [...midis, midis[0] + 12];
    const AC = globalThis.AudioContext;
    if (!AC) return;
    this.audio ??= new AC();
    const ctx = this.audio;
    void ctx.resume();
    this.stop();
    const t0 = ctx.currentTime + 0.05;
    const length = together ? 1.6 : 0.45;
    const peak = together ? 0.6 / midis.length : 0.25;
    midis.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t0 + (together ? 0 : i * 0.35);
      osc.type = 'triangle';
      osc.frequency.value = midiFrequency(midi + 12);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + length + 0.05);
      this.playing.push(osc);
    });
  }

  private stop(): void {
    for (const osc of this.playing) {
      osc.stop();
      osc.disconnect();
    }
    this.playing = [];
  }

  private name(n: Note): string {
    return noteName(n, this.notation());
  }
}
