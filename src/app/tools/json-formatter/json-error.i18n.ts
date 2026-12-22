// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

/** Spiegazioni degli errori JSON (json-error.ts), condivise da formattatore e visualizzatore. */
const it = {
  'jerr.end': 'il testo finisce troppo presto: manca una parentesi di chiusura } o ].',
  'jerr.string': 'una stringa non è chiusa: aggiungi le virgolette " alla fine.',
  'jerr.trailingComma': 'c\'è una virgola di troppo prima della parentesi: toglila.',
  'jerr.missingComma': 'manca una virgola fra due valori.',
  'jerr.missingColon': 'mancano i due punti : fra la chiave e il valore.',
  'jerr.missingKey': 'qui serve una chiave fra virgolette doppie, per esempio "nome".',
  'jerr.singleQuote': 'JSON accetta solo virgolette doppie ", non gli apici.',
  'jerr.smartQuote': 'le virgolette tipografiche non valgono: usa quelle dritte ".',
  'jerr.comment': 'JSON non ammette commenti: toglili.',
  'jerr.escape': 'sequenza con \\ non valida: per una barra rovesciata scrivi \\\\.',
  'jerr.extra': 'c\'è altro testo dopo la fine del JSON.',
  'jerr.word': '«{what}» non è un valore JSON: usa true, false o null, in minuscolo.',
  'jerr.key': 'la chiave «{what}» va scritta fra virgolette doppie.',
  'jerr.text': 'il testo «{what}» va scritto fra virgolette doppie.',
  'jerr.number': '«{what}» non è un numero valido: niente zeri iniziali, segno + o punto finale.',
  'jerr.char': 'qui non può esserci il carattere «{what}».',
  'jerr.unknown': 'controlla il testo nella riga evidenziata.',
};

const en: Record<keyof typeof it, string> = {
  'jerr.end': 'the text ends too early: a closing } or ] is missing.',
  'jerr.string': 'a string is not closed: add the " at the end.',
  'jerr.trailingComma': 'there is an extra comma before the bracket: remove it.',
  'jerr.missingComma': 'a comma is missing between two values.',
  'jerr.missingColon': 'the colon : between key and value is missing.',
  'jerr.missingKey': 'a key in double quotes is needed here, for example "name".',
  'jerr.singleQuote': 'JSON only accepts double quotes ", not single ones.',
  'jerr.smartQuote': 'curly quotes are not valid: use straight ones ".',
  'jerr.comment': 'JSON does not allow comments: remove them.',
  'jerr.escape': 'invalid \\ sequence: to write a backslash use \\\\.',
  'jerr.extra': 'there is more text after the end of the JSON.',
  'jerr.word': '“{what}” is not a JSON value: use true, false or null, in lower case.',
  'jerr.key': 'the key “{what}” must be in double quotes.',
  'jerr.text': 'the text “{what}” must be in double quotes.',
  'jerr.number': '“{what}” is not a valid number: no leading zeros, + sign or trailing dot.',
  'jerr.char': 'the character “{what}” cannot be here.',
  'jerr.unknown': 'check the text on the highlighted line.',
};

export const JSON_ERROR_DICTIONARIES: ToolDictionaries = { it, en };
