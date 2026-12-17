// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

let asked = false;

/**
 * Chiede al browser di non cancellare i dati del sito (preferiti, catene) quando libera spazio su disco.
 * Senza, Chrome ed Edge possono svuotare anche il localStorage dei siti usati meno di recente.
 * Chrome ed Edge decidono da soli (concesso di solito alle app installate), senza mostrare nulla.
 * Firefox invece mostra una richiesta di permesso: lì non si chiede. Una sola volta per sessione, errori ignorati.
 */
export function requestPersistentStorage(): void {
  if (asked) return;
  asked = true;
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist || !storage.persisted || /firefox\//i.test(navigator.userAgent)) return;
    void storage
      .persisted()
      .then((already) => (already ? true : storage.persist()))
      .catch(() => undefined);
  } catch {
    /* API assente o bloccata: si resta in modalità normale */
  }
}
