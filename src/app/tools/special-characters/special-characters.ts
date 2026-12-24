// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Simboli da copiare: ricerca, codice Unicode, entità HTML e scorciatoie da tastiera.
import { encodeHtml } from '../html-entities/entities';
import { GROUP_IDS, SYMBOLS, type GroupId } from './symbols';

export { GROUP_IDS, type GroupId };
export type GroupFilter = GroupId | 'all';
export const GROUP_FILTERS: readonly GroupFilter[] = ['all', ...GROUP_IDS];
export const MAX_QUERY = 60;

export interface SymbolInfo {
  char: string;
  group: GroupId;
  it: string;
  en: string;
}

export const ALL_SYMBOLS: readonly SymbolInfo[] = GROUP_IDS.flatMap((group) => SYMBOLS[group].map(([char, it, en]) => ({ char, group, it, en })));

const hex = (char: string): string => char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');

export const unicodeCode = (char: string): string => `U+${hex(char)}`;
/** Entità HTML: quella con il nome se esiste, altrimenti numerica. */
export const htmlEntity = (char: string): string => encodeHtml(char, { scope: 'all', format: 'named' });
export const cssEscape = (char: string): string => `\\${hex(char)}`;

/** Byte 0x80-0x9F di Windows-1252 che corrispondono a caratteri fuori da Latin-1. */
const CP1252: Record<string, number> = {
  '€': 128, '‚': 130, ƒ: 131, '„': 132, '…': 133, '†': 134, '‡': 135, '‰': 137, '‹': 139, Œ: 140, '‘': 145, '’': 146,
  '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, '›': 155, œ: 156,
};

/** Codice Alt di Windows (tastierino numerico, con lo zero davanti), solo per i caratteri di Windows-1252. */
export function windowsAlt(char: string): string | null {
  const cp = char.codePointAt(0)!;
  const code = CP1252[char] ?? (cp >= 160 && cp <= 255 ? cp : undefined);
  return code === undefined ? null : `Alt+0${code}`;
}

/** Scorciatoie di macOS con la tastiera USA (ABC): tasto da premere con Opzione; «⇧» per Maiusc. */
const MAC_OPTION: Record<string, string> = {
  '™': '2', '£': '3', '¢': '4', '∞': '5', '§': '6', '¶': '7', '•': '8', ª: '9', º: '0', '–': '-', '—': '⇧-', '≠': '=', '±': '⇧=',
  '©': 'G', '®': 'R', '€': '⇧2', '…': ';', '°': '⇧8', ø: 'O', Ø: '⇧O', π: 'P', '∏': '⇧P', '∑': 'W', '∂': 'D', ƒ: 'F', '∆': 'J',
  '√': 'V', '∫': 'B', µ: 'M', '≤': ',', '≥': '.', '÷': '/', '≈': 'X', Ω: 'Z', '¬': 'L', '“': '[', '”': '⇧[', '‘': ']', '’': '⇧]',
  '«': '\\', '»': '⇧\\', '¡': '1', '¿': '⇧/', ß: 'S', æ: "'", Æ: "⇧'", œ: 'Q', Œ: '⇧Q', '¥': 'Y', '†': 'T', '‡': '⇧7', ç: 'C',
  Ç: '⇧C', '·': '⇧9', '‰': '⇧R', å: 'A', Å: '⇧A',
};

/** Segni diacritici dei tasti morti USA: diacritico combinante → tasto con Opzione. */
const MAC_DEAD: Record<string, string> = { '\u0300': '`', '\u0301': 'E', '\u0302': 'I', '\u0308': 'U', '\u0303': 'N' };

export function macShortcut(char: string): string | null {
  const key = (k: string) => (k.startsWith('⇧') && k.length > 1 ? `⌥+⇧+${k.slice(1)}` : `⌥+${k}`);
  if (Object.hasOwn(MAC_OPTION, char)) return key(MAC_OPTION[char]);
  const [base, mark, ...rest] = char.normalize('NFD');
  if (!mark || rest.length > 0 || !Object.hasOwn(MAC_DEAD, mark) || !/[a-z]/i.test(base)) return null;
  return `${key(MAC_DEAD[mark])} → ${base === base.toUpperCase() ? '⇧+' : ''}${base.toUpperCase()}`;
}

/** Senza accenti e in minuscolo, per confrontare i nomi. */
const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const INDEX = ALL_SYMBOLS.map((s) => ({
  symbol: s,
  words: fold(`${s.it} ${s.en}`).split(/[^a-z0-9/]+/),
  code: unicodeCode(s.char).toLowerCase(),
  entity: htmlEntity(s.char).replace(/^&|;$/g, ''),
}));

/**
 * Filtra per gruppo e ricerca. Un solo carattere cerca il simbolo stesso (le lettere senza badare agli accenti
 * non contano); «U+2192» o «2192» il codice; «&rarr;» l'entità; altrimenti ogni parola deve essere l'inizio di
 * una parola del nome (italiano o inglese) o coincidere con l'entità.
 */
export function searchSymbols(query: string, group: GroupFilter): SymbolInfo[] {
  const raw = query.trim().slice(0, MAX_QUERY);
  const inGroup = INDEX.filter((e) => group === 'all' || e.symbol.group === group);
  if (!raw) return inGroup.map((e) => e.symbol);
  if ([...raw].length === 1) {
    const same = inGroup.filter((e) => e.symbol.char === raw);
    if (same.length > 0) return same.map((e) => e.symbol);
  }
  const code = /^(?:u\+)?([0-9a-f]{4,6})$/i.exec(raw);
  if (code) {
    const byCode = inGroup.filter((e) => e.code === `u+${code[1].toLowerCase()}`);
    if (byCode.length > 0) return byCode.map((e) => e.symbol);
  }
  // I nomi delle entità distinguono maiuscole e minuscole (&rarr; e &rArr; sono due frecce diverse).
  if (raw.startsWith('&')) return inGroup.filter((e) => e.entity === raw.replace(/^&|;$/g, '')).map((e) => e.symbol);
  const terms = raw.split(/\s+/);
  return inGroup.filter((e) => terms.every((t) => e.entity === t || e.words.some((w) => w.startsWith(fold(t))))).map((e) => e.symbol);
}
