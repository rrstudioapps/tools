// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Quoting per una shell POSIX (sh, bash, zsh): il comando generato si incolla senza sorprese.

/** Caratteri che la shell non interpreta mai in mezzo a un argomento. */
const SAFE = /^[A-Za-z0-9_./:@,+%-][A-Za-z0-9_./:=@,+%-]*$/;

/** Un argomento tale e quale: fra apici singoli se serve, con `'\''` per gli apici. */
export function shellQuote(value: string): string {
  if (SAFE.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Come shellQuote, ma lascia fuori dagli apici la `~` iniziale, così la shell la espande. */
export function shellPath(value: string): string {
  const tilde = /^~[A-Za-z0-9_.-]*(?=\/|$)/.exec(value)?.[0];
  if (!tilde) return shellQuote(value);
  const rest = value.slice(tilde.length + 1);
  if (value.length === tilde.length) return tilde;
  return `${tilde}/${rest ? shellQuote(rest) : ''}`;
}

/** Un nome che inizia con «-» verrebbe letto come opzione: davanti va «./». */
export function dashSafe(path: string): string {
  return path.startsWith('-') ? `./${path}` : path;
}

/** Righe non vuote di un campo «uno per riga», senza spazi ai bordi. */
export function lines(text: string): string[] {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '');
}

/** Voce della spiegazione: il pezzo di comando e la chiave del testo che lo descrive. */
export interface Part {
  token: string;
  key: string;
  params?: Record<string, string | number>;
}
