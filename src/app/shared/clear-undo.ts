// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Campo di testo con il valore che aveva prima di «Cancella». */
export interface FieldSnapshot {
  el: HTMLInputElement | HTMLTextAreaElement;
  value: string;
}

const TEXT_FIELDS = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=number], input[type=date], input[type=time], input[type=url], input[type=email], input[type=tel], input[type=password], input[type=datetime-local]';

/** Campi scrivibili con del contenuto. */
export function snapshotFields(root: HTMLElement): FieldSnapshot[] {
  return [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT_FIELDS)]
    .filter((el) => el.value !== '' && !el.readOnly && !el.disabled)
    .map((el) => ({ el, value: el.value }));
}

/** Campi svuotati o cambiati; null se qualcuno non c'è più (righe tolte): da soli non basterebbero a tornare indietro. */
export function lostFields(before: readonly FieldSnapshot[]): FieldSnapshot[] | null {
  if (before.some((f) => !f.el.isConnected)) return null;
  return before.filter((f) => f.el.value !== f.value);
}

/** Riscrive i valori come se li avesse digitati l'utente, così lo strumento li rilegge. */
export function restoreFields(fields: readonly FieldSnapshot[]): void {
  for (const { el, value } of fields) {
    if (!el.isConnected || el.value === value) continue;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
