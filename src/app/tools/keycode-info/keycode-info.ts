// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura: descrizione di un evento tastiera e frammenti di codice per intercettarlo.

/** I campi di un KeyboardEvent che ci servono (così i test non hanno bisogno del DOM). */
export interface KeyEventLike {
  key: string;
  code: string;
  keyCode: number;
  which: number;
  location: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  repeat: boolean;
  isComposing: boolean;
  getModifierState?(name: string): boolean;
}

export interface KeyInfo {
  key: string;
  code: string;
  keyCode: number;
  which: number;
  location: number;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
  repeat: boolean;
  composing: boolean;
  altGraph: boolean;
  capsLock: boolean;
  numLock: boolean;
}

export function describeKey(e: KeyEventLike): KeyInfo {
  const state = (name: string) => e.getModifierState?.(name) ?? false;
  return {
    key: e.key,
    code: e.code,
    keyCode: e.keyCode,
    which: e.which,
    location: e.location,
    ctrl: e.ctrlKey,
    shift: e.shiftKey,
    alt: e.altKey,
    meta: e.metaKey,
    repeat: e.repeat,
    composing: e.isComposing,
    altGraph: state('AltGraph'),
    capsLock: state('CapsLock'),
    numLock: state('NumLock'),
  };
}

/** Nome del valore di `location` secondo UI Events (DOM_KEY_LOCATION_*). */
export type LocationName = 'standard' | 'left' | 'right' | 'numpad';
export function locationName(location: number): LocationName {
  return (['standard', 'left', 'right', 'numpad'] as const)[location] ?? 'standard';
}

type Modifier = 'ctrl' | 'alt' | 'shift' | 'meta';
const MODIFIERS: readonly { id: Modifier; key: string; label: string; prop: string; angular: string }[] = [
  { id: 'ctrl', key: 'Control', label: 'Ctrl', prop: 'ctrlKey', angular: 'control' },
  { id: 'alt', key: 'Alt', label: 'Alt', prop: 'altKey', angular: 'alt' },
  { id: 'shift', key: 'Shift', label: 'Shift', prop: 'shiftKey', angular: 'shift' },
  { id: 'meta', key: 'Meta', label: 'Meta', prop: 'metaKey', angular: 'meta' },
];

/** Modificatori premuti, escluso quello che coincide con il tasto stesso. */
function activeModifiers(info: KeyInfo) {
  return MODIFIERS.filter((m) => info[m.id] && info.key !== m.key);
}

/** Il carattere « » si vede male: lo si chiama con il suo nome. */
export function keyLabel(key: string): string {
  if (key === ' ') return 'Space';
  return [...key].length === 1 ? key.toUpperCase() : key;
}

/** Combinazione leggibile, ad esempio «Ctrl+Shift+A». */
export function combo(info: KeyInfo): string {
  return [...activeModifiers(info).map((m) => m.label), keyLabel(info.key)].join('+');
}

/** Stringa JavaScript tra apici singoli. */
export function jsString(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export interface Snippet {
  id: 'key' | 'code' | 'angular';
  text: string;
}

function condition(info: KeyInfo, field: 'key' | 'code'): string {
  return [...activeModifiers(info).map((m) => `e.${m.prop}`), `e.${field} === ${jsString(info[field])}`].join(' && ');
}

/** Nome del tasto per gli eventi di Angular (`keydown.control.space`). */
function angularKey(key: string): string {
  if (key === ' ') return 'space';
  if (key === '.') return 'dot';
  return key.toLowerCase();
}

export function snippets(info: KeyInfo): Snippet[] {
  const listener = (field: 'key' | 'code') =>
    `document.addEventListener('keydown', (e) => {\n  if (${condition(info, field)}) {\n    e.preventDefault();\n  }\n});`;
  const out: Snippet[] = [{ id: 'key', text: listener('key') }];
  // le tastiere virtuali spesso non danno né `code` né un nome di tasto utile
  if (info.code) out.push({ id: 'code', text: listener('code') });
  if (info.key !== 'Unidentified') {
    const parts = [...activeModifiers(info).map((m) => m.angular), angularKey(info.key)];
    out.push({ id: 'angular', text: `(keydown.${parts.join('.')})="onKey($event)"` });
  }
  return out;
}

export function infoJson(info: KeyInfo): string {
  return JSON.stringify(info, null, 2);
}

/** Cronologia dal più recente; le ripetizioni del tasto tenuto premuto non aggiungono righe. */
export const HISTORY_MAX = 10;
export interface HistoryRow {
  n: number;
  info: KeyInfo;
}
export function addToHistory(rows: readonly HistoryRow[], info: KeyInfo): HistoryRow[] {
  if (info.repeat) return [...rows];
  return [{ n: (rows[0]?.n ?? 0) + 1, info }, ...rows].slice(0, HISTORY_MAX);
}
