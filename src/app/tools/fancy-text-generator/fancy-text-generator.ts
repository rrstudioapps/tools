// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Trasformazione del testo in stili Unicode. Logica pura: le mappe sono scritte a mano, carattere per carattere. */

export const MAX_TEXT = 10_000;

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

/** Caratteri come li vede chi legge: bandiere, emoji composte e lettere con accento restano un pezzo solo. */
const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (s: string): string[] => Array.from(SEGMENTER.segment(s), (p) => p.segment);
const reverseLines = (s: string): string => s.split('\n').map((l) => graphemes(l).reverse().join('')).join('\n');

/** Alfabeto di uno stile: stringhe di 26, 26 e 10 caratteri (vuota = quella classe resta invariata). */
interface Alphabet {
  upper: string;
  lower: string;
  digits: string;
}

export type FancyStyleId =
  | 'bold' | 'italic' | 'boldItalic' | 'sans' | 'monospace' | 'script' | 'fraktur' | 'doubleStruck'
  | 'circled' | 'squared' | 'smallCaps' | 'upsideDown' | 'strikethrough' | 'underline';

export type FancyKind = 'map' | 'flip' | 'combine';

export interface FancyStyle {
  id: FancyStyleId;
  kind: FancyKind;
}

/** Ordine di visualizzazione degli stili. */
export const FANCY_STYLES: readonly FancyStyle[] = [
  { id: 'bold', kind: 'map' },
  { id: 'italic', kind: 'map' },
  { id: 'boldItalic', kind: 'map' },
  { id: 'sans', kind: 'map' },
  { id: 'monospace', kind: 'map' },
  { id: 'script', kind: 'map' },
  { id: 'fraktur', kind: 'map' },
  { id: 'doubleStruck', kind: 'map' },
  { id: 'circled', kind: 'map' },
  { id: 'squared', kind: 'map' },
  { id: 'smallCaps', kind: 'map' },
  { id: 'upsideDown', kind: 'flip' },
  { id: 'strikethrough', kind: 'combine' },
  { id: 'underline', kind: 'combine' },
];

/**
 * Mappe a mano. Le lettere «mancanti» dei blocchi matematici (per esempio ℬ, ℯ, ℭ, ℂ, ℎ) sono quelle del blocco
 * delle lettere letterali, perché nel blocco matematico quei punti di codice sono riservati.
 * Corsivo, corsivo grassetto, script e gotico non hanno cifre: le cifre restano invariate.
 */
export const ALPHABETS: Record<Exclude<FancyStyleId, 'upsideDown' | 'strikethrough' | 'underline'>, Alphabet> = {
  bold: { upper: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙', lower: '𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳', digits: '𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗' },
  italic: { upper: '𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍', lower: '𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧', digits: '' },
  boldItalic: { upper: '𝑨𝑩𝑪𝑫𝑬𝑭𝑮𝑯𝑰𝑱𝑲𝑳𝑴𝑵𝑶𝑷𝑸𝑹𝑺𝑻𝑼𝑽𝑾𝑿𝒀𝒁', lower: '𝒂𝒃𝒄𝒅𝒆𝒇𝒈𝒉𝒊𝒋𝒌𝒍𝒎𝒏𝒐𝒑𝒒𝒓𝒔𝒕𝒖𝒗𝒘𝒙𝒚𝒛', digits: '' },
  sans: { upper: '𝖠𝖡𝖢𝖣𝖤𝖥𝖦𝖧𝖨𝖩𝖪𝖫𝖬𝖭𝖮𝖯𝖰𝖱𝖲𝖳𝖴𝖵𝖶𝖷𝖸𝖹', lower: '𝖺𝖻𝖼𝖽𝖾𝖿𝗀𝗁𝗂𝗃𝗄𝗅𝗆𝗇𝗈𝗉𝗊𝗋𝗌𝗍𝗎𝗏𝗐𝗑𝗒𝗓', digits: '𝟢𝟣𝟤𝟥𝟦𝟧𝟨𝟩𝟪𝟫' },
  monospace: { upper: '𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉', lower: '𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣', digits: '𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿' },
  script: { upper: '𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵', lower: '𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏', digits: '' },
  fraktur: { upper: '𝔄𝔅ℭ𝔇𝔈𝔉𝔊ℌℑ𝔍𝔎𝔏𝔐𝔑𝔒𝔓𝔔ℜ𝔖𝔗𝔘𝔙𝔚𝔛𝔜ℨ', lower: '𝔞𝔟𝔠𝔡𝔢𝔣𝔤𝔥𝔦𝔧𝔨𝔩𝔪𝔫𝔬𝔭𝔮𝔯𝔰𝔱𝔲𝔳𝔴𝔵𝔶𝔷', digits: '' },
  doubleStruck: { upper: '𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ', lower: '𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫', digits: '𝟘𝟙𝟚𝟛𝟜𝟝𝟞𝟟𝟠𝟡' },
  circled: { upper: 'ⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏ', lower: 'ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ', digits: '⓪①②③④⑤⑥⑦⑧⑨' },
  // Esiste solo la forma maiuscola: anche le minuscole diventano lettere nel quadrato (non si distingue più il caso).
  squared: { upper: '🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉', lower: '🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉', digits: '' },
  // Non esiste un maiuscoletto distinto per la x (resta x); la s usa ꜱ. Maiuscole e minuscole danno lo stesso segno.
  smallCaps: { upper: 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ', lower: 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ', digits: '' },
};

/** Capovolto: ogni carattere ha il suo omologo ruotato di 180°; il testo va poi letto al contrario. */
export const FLIP: Alphabet = {
  upper: '∀ᗺƆᗡƎℲ⅁HIſ⋊⅂WNOԀΌᴚS⊥∩ΛMX⅄Z',
  lower: 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz',
  digits: '0ƖᄅƐㄣϛ9ㄥ86',
};

/**
 * Punteggiatura del capovolto: ruotando e invertendo il testo, le parentesi vanno scambiate (altrimenti «(a)» diventa
 * «)ɐ(») e punti, virgole, apostrofi e punti interrogativi hanno un loro omologo.
 */
export const FLIP_PUNCT: readonly (readonly [string, string])[] = [
  ['(', ')'], [')', '('], ['[', ']'], [']', '['], ['{', '}'], ['}', '{'], ['<', '>'], ['>', '<'],
  ['.', '˙'], [',', "'"], ["'", ','], ['"', '„'], ['?', '¿'], ['!', '¡'], ['_', '‾'], ['&', '⅋'],
];

/** Segni combinanti: si aggiungono dopo ogni carattere visibile. */
export const COMBINING: Record<'strikethrough' | 'underline', string> = {
  strikethrough: '̶',
  underline: '̲',
};

function buildMap(a: Alphabet): Map<string, string> {
  const m = new Map<string, string>();
  const add = (from: string, to: string): void => {
    if (to === '') return;
    const t = Array.from(to);
    Array.from(from).forEach((c, i) => m.set(c, t[i]));
  };
  add(UPPER, a.upper);
  add(LOWER, a.lower);
  add(DIGITS, a.digits);
  return m;
}

const MAPS = new Map<FancyStyleId, Map<string, string>>();
for (const [id, a] of Object.entries(ALPHABETS)) MAPS.set(id as FancyStyleId, buildMap(a));
const FLIP_MAP = new Map([...buildMap(FLIP), ...FLIP_PUNCT]);

/** Mappa carattere → carattere di uno stile (`undefined` per i combinanti, che non hanno mappa). */
export function styleMap(id: FancyStyleId): ReadonlyMap<string, string> | undefined {
  return id === 'upsideDown' ? FLIP_MAP : MAPS.get(id);
}

/** Applica uno stile al testo. I caratteri senza corrispondenza (accenti, emoji…) restano invariati. */
export function applyStyle(text: string, id: FancyStyleId): string {
  const chars = Array.from(text.normalize('NFC')).slice(0, MAX_TEXT);
  if (id === 'strikethrough' || id === 'underline') {
    const mark = COMBINING[id];
    // un segno per carattere visibile: dentro un'emoji composta o una bandiera la spezzerebbe
    return graphemes(chars.join(''))
      .map((g) => (/^\s+$/u.test(g) || g.includes(mark) ? g : g + mark))
      .join('');
  }
  const map = styleMap(id)!;
  const mapped = chars.map((c) => map.get(c) ?? c).join('');
  // Capovolto: si scambia anche l'ordine, riga per riga, così il testo ruotato si legge nel verso giusto.
  return id === 'upsideDown' ? reverseLines(mapped) : mapped;
}

/** Operazione inversa di `applyStyle` (dove ha senso: gli stili non iniettivi perdono il caso delle lettere). */
export function removeStyle(text: string, id: FancyStyleId): string {
  if (id === 'strikethrough' || id === 'underline') return Array.from(text).filter((c) => c !== COMBINING[id]).join('');
  const map = styleMap(id)!;
  const back = new Map<string, string>();
  for (const [from, to] of map) if (!back.has(to)) back.set(to, from);
  const chars = id === 'upsideDown' ? reverseLines(text) : text;
  return Array.from(chars).map((c) => back.get(c) ?? c).join('');
}
