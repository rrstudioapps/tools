// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CHORDS, CHORD_IDS, KEYS, ROOT_IDS, SCALES, SCALE_IDS, diatonicTriads, midiFrequency, noteName, parseNote, parseNotes,
  pitchClass, recognize, rootMidi, rootNote, tones, transpose, type ChordId, type Note, type RootId, type ScaleId,
} from './chord-scale-finder';

const names = (ns: Note[]) => ns.map((n) => noteName(n, 'en')).join(' ');
const scale = (r: RootId, s: ScaleId) => names(tones(rootNote(r), SCALES[s]).map((t) => t.note));
const chord = (r: RootId, c: ChordId) => names(tones(rootNote(r), CHORDS[c].steps).map((t) => t.note));

describe('scale', () => {
  it.each([
    ['C', 'major', 'C D E F G A B'],
    ['F#', 'major', 'F♯ G♯ A♯ B C♯ D♯ E♯'],
    ['Gb', 'major', 'G♭ A♭ B♭ C♭ D♭ E♭ F'],
    ['F', 'major', 'F G A B♭ C D E'],
    ['A', 'minor', 'A B C D E F G'],
    ['A', 'harmonic', 'A B C D E F G♯'],
    ['A', 'melodic', 'A B C D E F♯ G♯'],
    ['D', 'dorian', 'D E F G A B C'],
    ['E', 'phrygian', 'E F G A B C D'],
    ['F', 'lydian', 'F G A B C D E'],
    ['G', 'mixolydian', 'G A B C D E F'],
    ['B', 'locrian', 'B C D E F G A'],
    ['G#', 'major', 'G♯ A♯ B♯ C♯ D♯ E♯ F♯♯'],
    ['C', 'pentMajor', 'C D E G A'],
    ['A', 'pentMinor', 'A C D E G'],
    ['C', 'blues', 'C E♭ F G♭ G B♭'],
    ['C', 'whole', 'C D E F♯ G♯ A♯'],
  ] as const)('%s %s', (r, s, out) => expect(scale(r, s)).toBe(out));

  it('ogni fondamentale e scala ha i semitoni giusti e al massimo due alterazioni', () => {
    for (const r of ROOT_IDS)
      for (const s of SCALE_IDS)
        for (const t of tones(rootNote(r), SCALES[s])) {
          expect(Math.abs(t.note.acc), `${r} ${s}`).toBeLessThanOrEqual(2);
          expect(pitchClass(t.note)).toBe((pitchClass(rootNote(r)) + t.semitones) % 12);
        }
  });

  it('gradi', () => {
    expect(tones(rootNote('C'), SCALES.blues).map((t) => t.degree)).toEqual(['1', '♭3', '4', '♭5', '5', '♭7']);
  });

  it('triadi diatoniche', () => {
    const t = diatonicTriads(tones(rootNote('C'), SCALES.major));
    expect(t.map((x) => x.roman)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(diatonicTriads(tones(rootNote('A'), SCALES.harmonic))[2]).toMatchObject({ roman: 'III+', chord: 'aug' });
    expect(diatonicTriads(tones(rootNote('C'), SCALES.blues))).toEqual([]);
  });
});

describe('accordi', () => {
  it.each([
    ['C', 'maj', 'C E G'],
    ['A', 'min', 'A C E'],
    ['B', 'dim', 'B D F'],
    ['C', 'aug', 'C E G♯'],
    ['D', 'sus4', 'D G A'],
    ['F#', 'maj', 'F♯ A♯ C♯'],
    ['Db', 'seven', 'D♭ F A♭ C♭'],
    ['C', 'dim7', 'C E♭ G♭ B♭♭'],
    ['E', 'm7b5', 'E G B♭ D'],
    ['C', 'maj9', 'C E G B D'],
  ] as const)('%s %s', (r, c, out) => expect(chord(r, c)).toBe(out));

  it('gradi estesi', () => expect(tones(rootNote('C'), CHORDS.nine.steps).map((t) => t.degree)).toEqual(['1', '3', '5', '♭7', '9']));

  it('ogni accordo si riconosce dalle sue note', () => {
    for (const r of ROOT_IDS)
      for (const c of CHORD_IDS) {
        const notes = tones(rootNote(r), CHORDS[c].steps).map((t) => t.note);
        expect(recognize(notes).some((m) => m.chord === c && !m.bass && pitchClass(m.root) === pitchClass(rootNote(r)))).toBe(true);
      }
  });
});

describe('note', () => {
  it.each([
    ['Do', 'C'], ['fa#', 'F♯'], ['Sib', 'B♭'], ['si', 'B'], ['b', 'B'], ['bb', 'B♭'], ['E♭', 'E♭'], ['Fa diesis', 'F♯'],
    ['mi bemolle', 'E♭'], ['B flat', 'B♭'], ['Fa doppio diesis', 'F♯♯'], ['Gx', 'G♯♯'], ['solbb', 'G♭♭'],
  ])('%s', (input, out) => expect(noteName(parseNote(input)!, 'en')).toBe(out));

  it('rifiuta ciò che non è una nota', () => {
    for (const x of ['', 'H', 'dox#', 'ciao', 'C###']) expect(parseNote(x), x).toBeNull();
  });

  it('elenco di note', () => {
    const r = parseNotes('Do, Mi bemolle - Sol zz');
    expect(names(r.notes)).toBe('C E♭ G');
    expect(r.bad).toEqual(['zz']);
    expect(parseNotes('C '.repeat(40)).notes).toHaveLength(16);
  });

  it('nomi italiani', () => expect(noteName({ letter: 4, acc: -1 }, 'it')).toBe('Sol♭'));
  it('oltre le due alterazioni si cambia lettera', () => expect(noteName(transpose(rootNote('A#'), 5, 10), 'en')).toBe('G♯'));
});

describe('riconoscimento', () => {
  const found = (text: string) =>
    recognize(parseNotes(text).notes).map((m) => noteName(m.root, 'en') + CHORDS[m.chord].suffix + (m.bass ? '/' + noteName(m.bass, 'en') : ''));
  it('stato fondamentale e rivolti', () => {
    expect(found('C E G')).toEqual(['C']);
    expect(found('E G C')).toEqual(['C/E']);
    expect(found('A C E G')).toEqual(['Am7', 'C6/A']);
    expect(found('C E G A')).toEqual(['C6', 'Am7/C']);
  });
  it('senza risultati', () => {
    expect(found('C')).toEqual([]);
    expect(found('C C#')).toEqual([]);
  });
});

describe('strumenti', () => {
  it('MIDI e frequenze', () => {
    expect(rootMidi(rootNote('C'))).toBe(48);
    expect(rootMidi({ letter: 0, acc: -1 })).toBe(59);
    expect(midiFrequency(69)).toBe(440);
    expect(midiFrequency(60)).toBeCloseTo(261.626, 3);
  });
  it('tre ottave di tasti', () => {
    expect(KEYS).toHaveLength(36);
    expect(KEYS.filter((k) => !k.black)).toHaveLength(21);
  });
});
