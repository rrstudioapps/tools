// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Alfabeti di compitazione (NATO/ICAO, italiano, tedesco DIN 5009 e tedesco tradizionale): logica pura. */

export type AlphabetId = 'nato' | 'it' | 'de' | 'de-old';
export const ALPHABET_IDS: readonly AlphabetId[] = ['nato', 'it', 'de', 'de-old'];
/** Caratteri massimi accettati in ingresso. */
export const MAX_INPUT = 2000;

export interface Alphabet {
  /** Lingua della voce con cui leggerlo. */
  voice: string;
  /** Carattere (maiuscolo o segno) → parola. */
  words: ReadonlyMap<string, string>;
  /** Altre grafie accettate dalla decodifica: parola → carattere. */
  aliases: Readonly<Record<string, string>>;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SYMBOLS = '.,-_@/:';

function build(voice: string, letters: string, digits: string, symbols: string, extra: [string, string][] = [], aliases: Record<string, string> = {}): Alphabet {
  const words = new Map<string, string>();
  const fill = (chars: string, list: string) => list.split('|').forEach((w, i) => words.set(chars[i], w));
  fill(LETTERS, letters);
  fill(DIGITS, digits);
  fill(SYMBOLS, symbols);
  for (const [c, w] of extra) words.set(c, w);
  return { voice, words, aliases };
}

const DE_DIGITS = 'Null|Eins|Zwei|Drei|Vier|Fünf|Sechs|Sieben|Acht|Neun';
const DE_SYMBOLS = 'Punkt|Komma|Bindestrich|Unterstrich|At|Schrägstrich|Doppelpunkt';
const DE_ALIASES = { zwo: '2', 'klammeraffe': '@' };

export const ALPHABETS: Readonly<Record<AlphabetId, Alphabet>> = {
  nato: build(
    'en',
    'Alfa|Bravo|Charlie|Delta|Echo|Foxtrot|Golf|Hotel|India|Juliett|Kilo|Lima|Mike|November|Oscar|Papa|Quebec|Romeo|Sierra|Tango|Uniform|Victor|Whiskey|X-ray|Yankee|Zulu',
    'Zero|One|Two|Three|Four|Five|Six|Seven|Eight|Nine',
    'Stop|Comma|Dash|Underscore|At|Slash|Colon',
    [],
    { alpha: 'A', juliet: 'J', whisky: 'W', xray: 'X', oh: '0', wun: '1', too: '2', tree: '3', fower: '4', fife: '5', ait: '8', niner: '9', dot: '.', hyphen: '-' },
  ),
  it: build(
    'it',
    'Ancona|Bari|Como|Domodossola|Empoli|Firenze|Genova|Hotel|Imola|Jolly|Kappa|Livorno|Milano|Napoli|Otranto|Palermo|Quarto|Roma|Savona|Torino|Udine|Venezia|Washington|Xilofono|York|Zara',
    'Zero|Uno|Due|Tre|Quattro|Cinque|Sei|Sette|Otto|Nove',
    'Punto|Virgola|Trattino|Trattino basso|Chiocciola|Barra|Due punti',
    [],
    { bologna: 'B', padova: 'P', kursaal: 'K', ics: 'X', ipsilon: 'Y', yogurt: 'Y', lineetta: '-' },
  ),
  de: build(
    'de',
    'Aachen|Berlin|Chemnitz|Düsseldorf|Essen|Frankfurt|Goslar|Hamburg|Ingelheim|Jena|Köln|Leipzig|München|Nürnberg|Offenbach|Potsdam|Quickborn|Rostock|Salzwedel|Tübingen|Unna|Völklingen|Wuppertal|Xanten|Ypsilon|Zwickau',
    DE_DIGITS,
    DE_SYMBOLS,
    [['Ä', 'Umlaut Aachen'], ['Ö', 'Umlaut Offenbach'], ['Ü', 'Umlaut Unna'], ['ß', 'Eszett']],
    DE_ALIASES,
  ),
  'de-old': build(
    'de',
    'Anton|Berta|Cäsar|Dora|Emil|Friedrich|Gustav|Heinrich|Ida|Julius|Kaufmann|Ludwig|Martha|Nordpol|Otto|Paula|Quelle|Richard|Samuel|Theodor|Ulrich|Viktor|Wilhelm|Xanthippe|Ypsilon|Zacharias',
    DE_DIGITS,
    DE_SYMBOLS,
    [['Ä', 'Ärger'], ['Ö', 'Ökonom'], ['Ü', 'Übermut'], ['ß', 'Eszett']],
    DE_ALIASES,
  ),
};

export interface Spelled {
  char: string;
  /** null se l'alfabeto non ha una parola per il carattere. */
  word: string | null;
}

/** Carattere da cercare nell'alfabeto: maiuscolo, senza accenti se la lettera accentata non ha una parola propria. */
function lookupKey(char: string, a: Alphabet): string {
  const upper = char === 'ß' || char === 'ẞ' ? 'ß' : char.toUpperCase();
  if (a.words.has(upper)) return upper;
  return upper.normalize('NFD').replace(/\p{M}/gu, '');
}

/** Compita il testo: righe → parole → caratteri. Righe e spazi vuoti si scartano. */
export function spell(text: string, id: AlphabetId): Spelled[][][] {
  const a = ALPHABETS[id];
  return text
    .slice(0, MAX_INPUT)
    .normalize('NFC')
    .split(/\r?\n/)
    .map((line) =>
      line
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => [...w].map((char) => ({ char, word: a.words.get(lookupKey(char, a)) ?? null }))),
    )
    .filter((line) => line.length > 0);
}

/** Testo compitato: parole separate da spazio, parole del testo da « / », righe conservate. I caratteri senza parola restano com'erano. */
export function spelledText(lines: Spelled[][][]): string {
  return lines.map((l) => l.map((w) => w.map((c) => c.word ?? c.char).join(' ')).join(' / ')).join('\n');
}

/** Testo per la sintesi vocale: virgole fra le parole di compitazione, punti fra le parole del testo. */
export function speechText(lines: Spelled[][][]): string {
  return lines.flatMap((l) => l.map((w) => w.map((c) => c.word ?? c.char).join(', '))).join('. ');
}

const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/\p{M}|[-‐‑]/gu, '');

export interface Decoded {
  text: string;
  /** Parole non riconosciute (senza doppioni), segnate con «?» nel testo. */
  unknown: string[];
}

/** Operazione inversa: dalle parole ai caratteri. «/» o «|» separano le parole del testo. */
export function decode(input: string, id: AlphabetId): Decoded {
  const a = ALPHABETS[id];
  const table = new Map<string, string>();
  for (const [char, word] of a.words) table.set(fold(word), char);
  for (const [word, char] of Object.entries(a.aliases)) table.set(fold(word), char);
  for (const d of DIGITS) table.set(d, d);
  const unknown = new Set<string>();
  const lines = input
    .slice(0, MAX_INPUT * 8)
    .normalize('NFC')
    .split(/\r?\n/)
    .map((line) => {
      // una lettera scritta da sola nel testo («/» compreso) separa le parole
      const tokens = line
        .replace(/[/|]/g, ' / ')
        .split(/[\s,;.]+/)
        .filter(Boolean)
        // «Alfa-Bravo»: si divide sul trattino solo se la parola intera non esiste (X-ray)
        .flatMap((t) => (table.has(fold(t)) ? [t] : t.split(/[-–—]+/).filter(Boolean)));
      let out = '';
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === '/') {
          out += ' ';
          continue;
        }
        // parole composte: «Trattino basso», «Umlaut Aachen», «X ray»
        const pair = i + 1 < tokens.length ? table.get(fold(`${tokens[i]} ${tokens[i + 1]}`)) ?? table.get(fold(tokens[i] + tokens[i + 1])) : undefined;
        if (pair !== undefined) {
          out += pair;
          i++;
          continue;
        }
        const char = table.get(fold(tokens[i]));
        if (char === undefined) unknown.add(tokens[i]);
        out += char ?? '?';
      }
      return out.trim().replace(/ {2,}/g, ' ');
    });
  return { text: lines.join('\n').trim(), unknown: [...unknown] };
}
