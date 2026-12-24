// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ALPHABETS, ALPHABET_IDS, decode, spell, spelledText, speechText } from './nato-alphabet';

describe('nato-alphabet', () => {
  it('le 26 lettere NATO/ICAO con la grafia ufficiale', () => {
    expect(spelledText(spell('abcdefghijklmnopqrstuvwxyz', 'nato'))).toBe(
      'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu',
    );
  });

  it('italiano e tedesco DIN 5009', () => {
    expect(spelledText(spell('Bari', 'it'))).toBe('Bari Ancona Roma Imola');
    expect(spelledText(spell('Köln', 'de'))).toBe('Köln Umlaut Offenbach Leipzig Nürnberg');
    expect(spelledText(spell('Äß', 'de-old'))).toBe('Ärger Eszett');
  });

  it('ogni alfabeto ha lettere, cifre e segni, senza parole doppie', () => {
    for (const id of ALPHABET_IDS) {
      const words = [...ALPHABETS[id].words.values()];
      expect(words.length).toBeGreaterThanOrEqual(43);
      expect(new Set(words).size).toBe(words.length);
      expect(words.every(Boolean)).toBe(true);
    }
  });

  it('parole, righe, accenti e caratteri sconosciuti', () => {
    expect(spelledText(spell('è 2\n\n€', 'it'))).toBe('Empoli / Due\n€');
    expect(spell('€', 'nato')[0][0][0].word).toBeNull();
    expect(spell('   \n ', 'nato')).toEqual([]);
    expect(speechText(spell('ab c', 'nato'))).toBe('Alfa, Bravo. Charlie');
  });

  it('decodifica con varianti, parole composte e separatori', () => {
    expect(decode('alpha, Juliet whisky x-ray X ray xray niner', 'nato').text).toBe('AJWXXX9');
    expect(decode('Alfa-Bravo / Charlie', 'nato').text).toBe('AB C');
    expect(decode('Bologna Ancona Trattino basso Due punti Due', 'it').text).toBe('BA_:2');
    expect(decode('koeln Umlaut Aachen zwo', 'de').text).toBe('KÄ2');
  });

  it('segnala le parole che non riconosce', () => {
    expect(decode('Alfa Pippo Pippo', 'nato')).toEqual({ text: 'A??', unknown: ['Pippo'] });
    expect(decode('', 'nato')).toEqual({ text: '', unknown: [] });
  });

  it('andata e ritorno con simboli e indirizzo', () => {
    const src = 'MARIO_ROSSI-2@ESEMPIO.IT';
    for (const id of ALPHABET_IDS) expect(decode(spelledText(spell(src, id)), id)).toEqual({ text: src, unknown: [] });
  });
});
