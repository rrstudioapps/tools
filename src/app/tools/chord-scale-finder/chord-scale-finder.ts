// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Accordi e scale con l'enarmonia corretta: ogni nota è lettera più alterazioni, e gli intervalli dicono
// sia di quante lettere sia di quanti semitoni ci si sposta.

export type Notation = 'it' | 'en';

export interface Note {
  /** 0 = Do/C … 6 = Si/B. */
  letter: number;
  /** Da -2 (doppio bemolle) a 2 (doppio diesis). */
  acc: number;
}

const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const NAMES: Record<Notation, string[]> = {
  it: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
  en: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
};
const ACC: Record<string, string> = { '-2': '♭♭', '-1': '♭', '0': '', '1': '♯', '2': '♯♯' };

const mod = (n: number, m: number) => ((n % m) + m) % m;

export const pitchClass = (n: Note): number => mod(LETTER_PC[n.letter] + n.acc, 12);
export const noteName = (n: Note, notation: Notation): string => NAMES[notation][n.letter] + ACC[String(n.acc)];

/** Nota a `steps` lettere e `semitones` semitoni sopra; oltre le due alterazioni si passa alla lettera vicina. */
export function transpose(root: Note, steps: number, semitones: number): Note {
  let letter = mod(root.letter + steps, 7);
  const target = mod(pitchClass(root) + semitones, 12);
  const accFor = (l: number) => mod(target - LETTER_PC[l] + 6, 12) - 6;
  let acc = accFor(letter);
  while (Math.abs(acc) > 2) {
    letter = mod(letter + Math.sign(acc), 7);
    acc = accFor(letter);
  }
  return { letter, acc };
}

export const ROOT_IDS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'] as const;
export type RootId = (typeof ROOT_IDS)[number];

export function rootNote(id: RootId): Note {
  return { letter: NAMES.en.indexOf(id[0]), acc: id[1] === '#' ? 1 : id[1] === 'b' ? -1 : 0 };
}

/** Intervallo: lettere e semitoni sopra la fondamentale. */
type Interval = readonly [steps: number, semitones: number];

const T1: Interval = [0, 0];
const M2: Interval = [1, 2];
const m3: Interval = [2, 3];
const M3: Interval = [2, 4];
const P4: Interval = [3, 5];
const d5: Interval = [4, 6];
const P5: Interval = [4, 7];
const A5: Interval = [4, 8];
const M6: Interval = [5, 9];
const d7: Interval = [6, 9];
const m7: Interval = [6, 10];
const M7: Interval = [6, 11];
const M9: Interval = [8, 14];

export const CHORDS = {
  maj: { suffix: '', steps: [T1, M3, P5] },
  min: { suffix: 'm', steps: [T1, m3, P5] },
  dim: { suffix: 'dim', steps: [T1, m3, d5] },
  aug: { suffix: 'aug', steps: [T1, M3, A5] },
  sus2: { suffix: 'sus2', steps: [T1, M2, P5] },
  sus4: { suffix: 'sus4', steps: [T1, P4, P5] },
  power: { suffix: '5', steps: [T1, P5] },
  six: { suffix: '6', steps: [T1, M3, P5, M6] },
  m6: { suffix: 'm6', steps: [T1, m3, P5, M6] },
  seven: { suffix: '7', steps: [T1, M3, P5, m7] },
  maj7: { suffix: 'maj7', steps: [T1, M3, P5, M7] },
  m7: { suffix: 'm7', steps: [T1, m3, P5, m7] },
  m7b5: { suffix: 'm7♭5', steps: [T1, m3, d5, m7] },
  dim7: { suffix: 'dim7', steps: [T1, m3, d5, d7] },
  mmaj7: { suffix: 'm(maj7)', steps: [T1, m3, P5, M7] },
  aug7: { suffix: '7♯5', steps: [T1, M3, A5, m7] },
  add9: { suffix: 'add9', steps: [T1, M3, P5, M9] },
  nine: { suffix: '9', steps: [T1, M3, P5, m7, M9] },
  maj9: { suffix: 'maj9', steps: [T1, M3, P5, M7, M9] },
  m9: { suffix: 'm9', steps: [T1, m3, P5, m7, M9] },
} as const satisfies Record<string, { suffix: string; steps: readonly Interval[] }>;
export type ChordId = keyof typeof CHORDS;
export const CHORD_IDS = Object.keys(CHORDS) as ChordId[];

const heptatonic = (...semis: number[]): Interval[] => semis.map((s, i) => [i, s]);

export const SCALES = {
  major: heptatonic(0, 2, 4, 5, 7, 9, 11),
  minor: heptatonic(0, 2, 3, 5, 7, 8, 10),
  harmonic: heptatonic(0, 2, 3, 5, 7, 8, 11),
  melodic: heptatonic(0, 2, 3, 5, 7, 9, 11),
  dorian: heptatonic(0, 2, 3, 5, 7, 9, 10),
  phrygian: heptatonic(0, 1, 3, 5, 7, 8, 10),
  lydian: heptatonic(0, 2, 4, 6, 7, 9, 11),
  mixolydian: heptatonic(0, 2, 4, 5, 7, 9, 10),
  locrian: heptatonic(0, 1, 3, 5, 6, 8, 10),
  pentMajor: [T1, M2, M3, P5, M6],
  pentMinor: [T1, m3, P4, P5, m7],
  blues: [T1, m3, P4, d5, P5, m7],
  whole: [T1, M2, M3, [3, 6], [4, 8], [5, 10]],
} as const satisfies Record<string, readonly Interval[]>;
export type ScaleId = keyof typeof SCALES;
export const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

export interface Tone {
  note: Note;
  /** Grado rispetto alla scala maggiore: «1», «♭3», «9». */
  degree: string;
  semitones: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];

export function tones(root: Note, intervals: readonly Interval[]): Tone[] {
  return intervals.map(([steps, semitones]) => {
    const diff = semitones - (MAJOR[steps % 7] + 12 * Math.floor(steps / 7));
    return { note: transpose(root, steps, semitones), degree: ACC[String(diff)] + (steps + 1), semitones };
  });
}

export interface Triad {
  roman: string;
  root: Note;
  chord: ChordId;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Triadi costruite sui gradi di una scala di sette note; vuoto per le altre. */
export function diatonicTriads(scale: readonly Tone[]): Triad[] {
  if (scale.length !== 7) return [];
  return scale.map((t, i) => {
    const above = (k: number) => mod(pitchClass(scale[(i + k) % 7].note) - pitchClass(t.note), 12);
    const third = above(2);
    const fifth = above(4);
    const chord: ChordId = third === 4 ? (fifth === 8 ? 'aug' : 'maj') : fifth === 6 ? 'dim' : 'min';
    const numeral = third === 4 ? ROMAN[i] : ROMAN[i].toLowerCase();
    return { roman: numeral + (chord === 'dim' ? '°' : chord === 'aug' ? '+' : ''), root: t.note, chord };
  });
}

/** «Fa#», «Sib», «E♭», «do diesis», «B flat»: null se non è una nota. */
export function parseNote(text: string): Note | null {
  const m = /^(do|re|mi|fa|sol|la|si|[a-g])((?:#|♯|b|♭|x|𝄪|𝄫|diesis|bemolle|sharp|flat|doppio|double)*)$/iu.exec(text.replace(/\s+/g, ''));
  if (!m) return null;
  const name = m[1].toLowerCase();
  const letter = name.length === 1 ? 'cdefgab'.indexOf(name) : ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'].indexOf(name);
  let acc = 0;
  let times = 1;
  for (const [token] of m[2].toLowerCase().matchAll(/diesis|bemolle|sharp|flat|doppio|double|#|♯|b|♭|x|𝄪|𝄫/gu)) {
    if (token === 'doppio' || token === 'double') times = 2;
    else {
      acc += times * (token === 'x' || token === '𝄪' ? 2 : token === '𝄫' ? -2 : /^(#|♯|diesis|sharp)$/.test(token) ? 1 : -1);
      times = 1;
    }
  }
  return Math.abs(acc) > 2 ? null : { letter, acc };
}

export const MAX_NOTES = 16;

/** Elenco di note separate da spazi, virgole o trattini; `bad` sono i pezzi non riconosciuti. */
export function parseNotes(text: string): { notes: Note[]; bad: string[] } {
  const pieces = text
    .replace(/(doppio|double)[\s-]+/gi, '$1')
    .replace(/[\s-]+(?=(diesis|bemolle|sharp|flat|doppio|double))/gi, '')
    .split(/[\s,;+/–-]+/)
    .filter(Boolean)
    .slice(0, MAX_NOTES);
  const notes: Note[] = [];
  const bad: string[] = [];
  for (const p of pieces) {
    const n = parseNote(p);
    if (n) notes.push(n);
    else bad.push(p);
  }
  return { notes, bad };
}

export interface Match {
  root: Note;
  chord: ChordId;
  /** Nota al basso, se diversa dalla fondamentale (rivolto). */
  bass: Note | null;
  tones: Tone[];
}

/** Accordi con esattamente queste note (la prima è il basso); in testa quelli in stato fondamentale. */
export function recognize(notes: readonly Note[]): Match[] {
  const set = new Set(notes.map(pitchClass));
  if (set.size < 2) return [];
  const out: Match[] = [];
  for (const root of notes.filter((n, i) => notes.findIndex((o) => pitchClass(o) === pitchClass(n)) === i)) {
    for (const chord of CHORD_IDS) {
      const pcs = CHORDS[chord].steps.map(([, s]) => mod(pitchClass(root) + s, 12));
      if (new Set(pcs).size !== set.size || !pcs.every((p) => set.has(p))) continue;
      const bass = pitchClass(notes[0]) === pitchClass(root) ? null : notes[0];
      out.push({ root, chord, bass, tones: tones(root, CHORDS[chord].steps) });
    }
  }
  return out.sort((a, b) => Number(!!a.bass) - Number(!!b.bass));
}

/** Numero MIDI della fondamentale nella terza ottava (48 = Do3). */
export function rootMidi(root: Note): number {
  const m = 48 + LETTER_PC[root.letter] + root.acc;
  return m < 48 ? m + 12 : m;
}

export const midiFrequency = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export interface Key {
  midi: number;
  black: boolean;
  /** Posizione orizzontale in larghezze di tasto bianco. */
  x: number;
}

/** Tastiera da Do3 a Si5. */
export const KEYS: readonly Key[] = (() => {
  const out: Key[] = [];
  let white = 0;
  for (let midi = 48; midi <= 83; midi++) {
    const black = !LETTER_PC.includes(midi % 12);
    out.push({ midi, black, x: black ? white - 0.32 : white++ });
  }
  return out;
})();

/** Corde a vuoto in accordatura standard, dalla più acuta. */
export const STRINGS: readonly number[] = [64, 59, 55, 50, 45, 40];
export const FRETS = 12;
