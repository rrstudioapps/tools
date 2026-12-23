// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Metodi HTTP con le proprietà di RFC 9110 (par. 9): sicuro, idempotente, memorizzabile in cache.
import type { Localized } from './http-reference.data-status';

export interface HttpMethod {
  name: string;
  safe: boolean;
  idempotent: boolean;
  /** 'yes' se le risposte si possono memorizzare, 'rare' solo in casi particolari (POST con freschezza esplicita). */
  cacheable: 'yes' | 'rare' | 'no';
  rfc: string;
  meaning: Localized;
}

const m = (name: string, safe: boolean, idempotent: boolean, cacheable: HttpMethod['cacheable'], rfc: string, it: string, en: string): HttpMethod => ({
  name, safe, idempotent, cacheable, rfc, meaning: { it, en },
});

export const HTTP_METHODS: readonly HttpMethod[] = [
  m('GET', true, true, 'yes', 'RFC 9110 §9.3.1', 'Legge una risorsa senza modificarla.', 'Reads a resource without changing it.'),
  m('HEAD', true, true, 'yes', 'RFC 9110 §9.3.2', 'Come GET ma restituisce solo le intestazioni.', 'Like GET but returns only the headers.'),
  m('POST', false, false, 'rare', 'RFC 9110 §9.3.3', 'Invia dati da elaborare o crea una risorsa; ripeterlo può creare duplicati.', 'Sends data to process or creates a resource; repeating it may create duplicates.'),
  m('PUT', false, true, 'no', 'RFC 9110 §9.3.4', 'Sostituisce per intero la risorsa con quella inviata (o la crea).', 'Replaces the whole resource with the one sent (or creates it).'),
  m('DELETE', false, true, 'no', 'RFC 9110 §9.3.5', 'Elimina la risorsa.', 'Deletes the resource.'),
  m('CONNECT', false, false, 'no', 'RFC 9110 §9.3.6', 'Apre un tunnel verso il server (usato dai proxy per HTTPS).', 'Opens a tunnel to the server (used by proxies for HTTPS).'),
  m('OPTIONS', true, true, 'no', 'RFC 9110 §9.3.7', 'Descrive le opzioni di comunicazione; è la richiesta di verifica (preflight) del CORS.', 'Describes the communication options; it is the CORS preflight request.'),
  m('TRACE', true, true, 'no', 'RFC 9110 §9.3.8', 'Restituisce la richiesta ricevuta, per diagnostica; di solito disabilitato.', 'Echoes the request received, for diagnostics; usually disabled.'),
  m('PATCH', false, false, 'rare', 'RFC 5789', 'Modifica parzialmente una risorsa; non è idempotente per definizione.', 'Partially modifies a resource; not idempotent by definition.'),
];
