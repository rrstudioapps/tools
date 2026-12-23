// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Intestazioni HTTP comuni. I nomi sono quelli tecnici (invariati), le descrizioni sono in italiano e inglese.
import type { Localized } from './http-reference.data-status';

export type HeaderKind = 'request' | 'response' | 'both';

export interface HttpHeader {
  name: string;
  kind: HeaderKind;
  example: string;
  desc: Localized;
}

const h = (name: string, kind: HeaderKind, example: string, it: string, en: string): HttpHeader => ({ name, kind, example, desc: { it, en } });

export const HTTP_HEADERS: readonly HttpHeader[] = [
  // contenuto
  h('Accept', 'request', 'text/html, application/json;q=0.9', 'Tipi di contenuto che il client sa gestire, con preferenze (q).', 'Content types the client can handle, with preferences (q).'),
  h('Accept-Charset', 'request', 'utf-8', 'Codifiche di caratteri accettate (obsoleto: oggi si usa UTF-8).', 'Accepted character sets (obsolete: UTF-8 is used today).'),
  h('Accept-Encoding', 'request', 'gzip, br', 'Compressioni che il client sa decodificare.', 'Compression schemes the client can decode.'),
  h('Accept-Language', 'request', 'it-IT, en;q=0.8', 'Lingue preferite dall\'utente, in ordine.', 'The user\'s preferred languages, in order.'),
  h('Accept-Ranges', 'response', 'bytes', 'Indica se il server accetta richieste di intervalli di byte.', 'Tells whether the server accepts byte-range requests.'),
  h('Content-Disposition', 'response', 'attachment; filename="rapporto.pdf"', 'Indica se mostrare il contenuto nella pagina o scaricarlo, e con quale nome.', 'Whether to show the content inline or download it, and under what name.'),
  h('Content-Encoding', 'response', 'gzip', 'Compressione applicata al corpo.', 'Compression applied to the body.'),
  h('Content-Language', 'response', 'it', 'Lingua del contenuto.', 'Language of the content.'),
  h('Content-Length', 'both', '348', 'Dimensione del corpo in byte.', 'Size of the body in bytes.'),
  h('Content-Location', 'response', '/documenti/42', 'Indirizzo diretto della rappresentazione restituita.', 'Direct address of the representation returned.'),
  h('Content-Range', 'response', 'bytes 200-999/5000', 'Quale parte della risorsa contiene una risposta 206.', 'Which part of the resource a 206 response carries.'),
  h('Content-Type', 'both', 'application/json; charset=utf-8', 'Tipo MIME (e codifica) del corpo.', 'MIME type (and charset) of the body.'),
  h('Transfer-Encoding', 'both', 'chunked', 'Modo in cui il corpo è trasferito (per esempio a pezzi, senza Content-Length).', 'How the body is transferred (for example in chunks, without Content-Length).'),
  h('TE', 'request', 'trailers', 'Codifiche di trasferimento accettate dal client.', 'Transfer encodings the client accepts.'),
  h('Trailer', 'both', 'Expires', 'Elenca le intestazioni inviate dopo il corpo.', 'Lists the headers sent after the body.'),
  // cache e condizionali
  h('Age', 'response', '120', 'Secondi trascorsi da quando la risposta è in una cache.', 'Seconds the response has been in a cache.'),
  h('Cache-Control', 'both', 'public, max-age=3600', 'Regole di memorizzazione in cache: durata, privata o pubblica, no-store, revalidazione.', 'Caching rules: lifetime, private or public, no-store, revalidation.'),
  h('Clear-Site-Data', 'response', '"cache", "cookies"', 'Chiede al browser di cancellare dati del sito (cache, cookie, storage).', 'Asks the browser to clear site data (cache, cookies, storage).'),
  h('ETag', 'response', '"33a64df5"', 'Identificatore della versione della risorsa, per le richieste condizionali.', 'Identifier of the resource version, for conditional requests.'),
  h('Expires', 'response', 'Wed, 21 Oct 2026 07:28:00 GMT', 'Data dopo la quale la risposta è scaduta (superata da Cache-Control: max-age).', 'Date after which the response is stale (superseded by Cache-Control: max-age).'),
  h('If-Match', 'request', '"33a64df5"', 'Esegue la richiesta solo se l\'ETag coincide: evita aggiornamenti persi.', 'Runs the request only if the ETag matches: avoids lost updates.'),
  h('If-Modified-Since', 'request', 'Wed, 21 Oct 2026 07:28:00 GMT', 'Chiede il contenuto solo se modificato dopo la data indicata (altrimenti 304).', 'Asks for the content only if modified after the date (otherwise 304).'),
  h('If-None-Match', 'request', '"33a64df5"', 'Chiede il contenuto solo se l\'ETag è diverso (altrimenti 304).', 'Asks for the content only if the ETag differs (otherwise 304).'),
  h('If-Range', 'request', '"33a64df5"', 'Richiesta di intervallo valida solo se la risorsa non è cambiata.', 'A range request that holds only if the resource has not changed.'),
  h('If-Unmodified-Since', 'request', 'Wed, 21 Oct 2026 07:28:00 GMT', 'Esegue la richiesta solo se la risorsa non è cambiata dopo la data.', 'Runs the request only if the resource has not changed since the date.'),
  h('Last-Modified', 'response', 'Wed, 21 Oct 2026 07:28:00 GMT', 'Data dell\'ultima modifica della risorsa.', 'Date the resource was last modified.'),
  h('Pragma', 'both', 'no-cache', 'Vecchia intestazione di cache di HTTP/1.0, sostituita da Cache-Control.', 'Old HTTP/1.0 cache header, replaced by Cache-Control.'),
  h('Vary', 'response', 'Accept-Encoding, Accept-Language', 'Intestazioni della richiesta da cui dipende la risposta: le cache le usano come chiave.', 'Request headers the response depends on: caches use them as a key.'),
  // autenticazione e cookie
  h('Authorization', 'request', 'Bearer eyJhbGciOi…', 'Credenziali del client (Basic, Bearer, ecc.).', 'The client\'s credentials (Basic, Bearer, etc.).'),
  h('WWW-Authenticate', 'response', 'Bearer realm="api"', 'Schema di autenticazione richiesto, accompagna il 401.', 'Authentication scheme required; accompanies a 401.'),
  h('Proxy-Authenticate', 'response', 'Basic realm="proxy"', 'Autenticazione richiesta dal proxy, accompagna il 407.', 'Authentication required by the proxy; accompanies a 407.'),
  h('Proxy-Authorization', 'request', 'Basic dXNlcjpwYXNz', 'Credenziali per il proxy.', 'Credentials for the proxy.'),
  h('Cookie', 'request', 'sid=abc123; tema=scuro', 'Cookie che il browser rimanda al server.', 'Cookies the browser sends back to the server.'),
  h('Set-Cookie', 'response', 'sid=abc123; HttpOnly; Secure; SameSite=Lax', 'Crea o aggiorna un cookie, con attributi di sicurezza.', 'Creates or updates a cookie, with security attributes.'),
  h('Idempotency-Key', 'request', '8e03978e-40d5-43e8-bc93-6894a57f9324', 'Chiave unica che rende sicuro ripetere un POST (usata da molte API di pagamento).', 'A unique key that makes a POST safe to repeat (used by many payment APIs).'),
  // CORS e sicurezza
  h('Access-Control-Allow-Credentials', 'response', 'true', 'Consente al codice di pagina di inviare cookie e credenziali nelle richieste tra origini.', 'Lets page code send cookies and credentials in cross-origin requests.'),
  h('Access-Control-Allow-Headers', 'response', 'Content-Type, Authorization', 'Intestazioni consentite nelle richieste tra origini (risposta al preflight).', 'Headers allowed in cross-origin requests (preflight reply).'),
  h('Access-Control-Allow-Methods', 'response', 'GET, POST, PUT', 'Metodi consentiti tra origini (risposta al preflight).', 'Methods allowed across origins (preflight reply).'),
  h('Access-Control-Allow-Origin', 'response', 'https://esempio.it', 'Origine autorizzata a leggere la risposta (CORS), oppure *.', 'Origin allowed to read the response (CORS), or *.'),
  h('Access-Control-Expose-Headers', 'response', 'X-Total-Count', 'Intestazioni di risposta leggibili dal codice di pagina.', 'Response headers readable by page code.'),
  h('Access-Control-Max-Age', 'response', '86400', 'Per quanti secondi si può ricordare l\'esito del preflight.', 'For how many seconds the preflight result may be cached.'),
  h('Access-Control-Request-Headers', 'request', 'Content-Type', 'Nel preflight, le intestazioni che la richiesta vera userà.', 'In the preflight, the headers the real request will use.'),
  h('Access-Control-Request-Method', 'request', 'PUT', 'Nel preflight, il metodo che la richiesta vera userà.', 'In the preflight, the method the real request will use.'),
  h('Content-Security-Policy', 'response', 'default-src \'self\'', 'Elenca da dove la pagina può caricare script, stili e altre risorse (difesa da XSS).', 'Lists where the page may load scripts, styles and other resources (XSS defence).'),
  h('Cross-Origin-Embedder-Policy', 'response', 'require-corp', 'Richiede che le risorse incorporate lo consentano (serve per l\'isolamento tra origini).', 'Requires embedded resources to opt in (needed for cross-origin isolation).'),
  h('Cross-Origin-Opener-Policy', 'response', 'same-origin', 'Isola la finestra dalle altre origini che la aprono.', 'Isolates the window from other origins that open it.'),
  h('Cross-Origin-Resource-Policy', 'response', 'same-site', 'Chi può incorporare la risorsa (stessa origine, stesso sito o chiunque).', 'Who may embed the resource (same origin, same site or anyone).'),
  h('Origin', 'request', 'https://esempio.it', 'Origine (schema, host e porta) da cui parte la richiesta; usata da CORS e CSRF.', 'Origin (scheme, host and port) the request comes from; used by CORS and CSRF.'),
  h('Permissions-Policy', 'response', 'camera=(), geolocation=(self)', 'Abilita o blocca funzioni del browser (fotocamera, posizione) per la pagina e gli iframe.', 'Enables or blocks browser features (camera, location) for the page and iframes.'),
  h('Referrer-Policy', 'response', 'strict-origin-when-cross-origin', 'Quanto dell\'indirizzo di provenienza inviare nell\'intestazione Referer.', 'How much of the source address to send in the Referer header.'),
  h('Sec-Fetch-Dest', 'request', 'document', 'Per cosa sarà usata la risorsa richiesta (documento, immagine, script…).', 'What the requested resource will be used for (document, image, script…).'),
  h('Sec-Fetch-Mode', 'request', 'cors', 'Modalità della richiesta (cors, navigate, no-cors…).', 'Mode of the request (cors, navigate, no-cors…).'),
  h('Sec-Fetch-Site', 'request', 'same-origin', 'Relazione tra l\'origine della richiesta e quella del server.', 'Relationship between the request\'s origin and the server\'s.'),
  h('Sec-Fetch-User', 'request', '?1', 'Presente se la richiesta nasce da un gesto dell\'utente.', 'Present when the request comes from a user gesture.'),
  h('Strict-Transport-Security', 'response', 'max-age=31536000; includeSubDomains', 'Obbliga il browser a usare solo HTTPS con questo sito per il tempo indicato (HSTS).', 'Forces the browser to use only HTTPS with this site for the given time (HSTS).'),
  h('Upgrade-Insecure-Requests', 'request', '1', 'Il client preferisce una versione HTTPS della risorsa.', 'The client prefers an HTTPS version of the resource.'),
  h('X-Content-Type-Options', 'response', 'nosniff', 'Impedisce al browser di indovinare il tipo MIME diverso da Content-Type.', 'Stops the browser guessing a MIME type different from Content-Type.'),
  h('X-Frame-Options', 'response', 'DENY', 'Vieta di incorporare la pagina in un frame (clickjacking); oggi si usa frame-ancestors di CSP.', 'Forbids embedding the page in a frame (clickjacking); CSP frame-ancestors is used today.'),
  h('X-XSS-Protection', 'response', '0', 'Filtro XSS dei vecchi browser, obsoleto e da disattivare con 0.', 'XSS filter of old browsers, obsolete and best turned off with 0.'),
  // connessione, proxy, reindirizzamento
  h('Connection', 'both', 'keep-alive', 'Controlla la connessione (keep-alive, close, upgrade); non esiste in HTTP/2.', 'Controls the connection (keep-alive, close, upgrade); not used in HTTP/2.'),
  h('Keep-Alive', 'both', 'timeout=5, max=1000', 'Parametri di una connessione persistente HTTP/1.1.', 'Parameters of an HTTP/1.1 persistent connection.'),
  h('Upgrade', 'both', 'websocket', 'Chiede di passare ad altro protocollo (per esempio WebSocket).', 'Asks to switch to another protocol (for example WebSocket).'),
  h('Forwarded', 'request', 'for=192.0.2.60;proto=https', 'Informazioni del client originale aggiunte dai proxy (forma standard).', 'Original client information added by proxies (standard form).'),
  h('X-Forwarded-For', 'request', '203.0.113.7, 198.51.100.2', 'Indirizzi IP del client e dei proxy attraversati.', 'IP addresses of the client and of the proxies crossed.'),
  h('X-Forwarded-Host', 'request', 'www.esempio.it', 'Host originale richiesto dal client prima del proxy.', 'The original host the client asked for before the proxy.'),
  h('X-Forwarded-Proto', 'request', 'https', 'Protocollo originale (http o https) usato dal client.', 'The original protocol (http or https) the client used.'),
  h('Via', 'both', '1.1 proxy.esempio.it', 'Proxy e gateway attraversati dalla richiesta o dalla risposta.', 'Proxies and gateways crossed by the request or response.'),
  h('Host', 'request', 'www.esempio.it', 'Nome (e porta) del server richiesto: obbligatorio in HTTP/1.1.', 'Name (and port) of the requested server: mandatory in HTTP/1.1.'),
  h('Location', 'response', '/nuova-pagina', 'Indirizzo di destinazione di un reindirizzamento (3xx) o della risorsa creata (201).', 'Target address of a redirect (3xx) or of the created resource (201).'),
  h('Link', 'response', '</style.css>; rel=preload; as=style', 'Collegamenti a risorse correlate, per esempio precaricamenti e paginazione.', 'Links to related resources, for example preloads and pagination.'),
  h('Retry-After', 'response', '120', 'Dopo quanti secondi (o a quale data) riprovare: con 429, 503 e 3xx.', 'After how many seconds (or at what date) to retry: with 429, 503 and 3xx.'),
  // richiesta e risposta generali
  h('Date', 'both', 'Wed, 21 Oct 2026 07:28:00 GMT', 'Data e ora di creazione del messaggio, sempre in GMT.', 'Date and time the message was created, always in GMT.'),
  h('Allow', 'response', 'GET, HEAD, POST', 'Metodi supportati dalla risorsa; accompagna il 405.', 'Methods the resource supports; accompanies a 405.'),
  h('Expect', 'request', '100-continue', 'Aspettativa che il server deve soddisfare prima del corpo (100-continue).', 'An expectation the server must meet before the body (100-continue).'),
  h('From', 'request', 'webmaster@esempio.it', 'Email di chi gestisce il client automatico (crawler).', 'Email of whoever runs the automated client (crawler).'),
  h('Range', 'request', 'bytes=0-1023', 'Chiede solo una parte della risorsa.', 'Asks for only part of the resource.'),
  h('Referer', 'request', 'https://esempio.it/pagina', 'Indirizzo della pagina da cui si arriva (il nome ha un errore di battitura storico).', 'Address of the page the user comes from (the name has a historic typo).'),
  h('Server', 'response', 'nginx/1.27', 'Software del server; meglio non rivelare la versione.', 'Server software; better not to reveal the version.'),
  h('Server-Timing', 'response', 'db;dur=53, app;dur=47.2', 'Tempi di elaborazione lato server, visibili negli strumenti del browser.', 'Server-side timings, visible in the browser developer tools.'),
  h('User-Agent', 'request', 'Mozilla/5.0 (X11; Linux x86_64) …', 'Identifica il software del client (browser, app, bot).', 'Identifies the client software (browser, app, bot).'),
  h('X-Request-ID', 'both', 'f058ebd6-02f7-4d3f-942e-904344e8cde5', 'Identificatore della richiesta per seguirla nei log fra più servizi (non standard).', 'Request identifier to follow it in logs across services (non-standard).'),
  h('RateLimit-Limit', 'response', '100', 'Quante richieste sono consentite nella finestra attuale (limiti di frequenza; bozza IETF, non ancora uno standard).', 'How many requests are allowed in the current window (rate limits; IETF draft, not yet a standard).'),
  h('RateLimit-Remaining', 'response', '42', 'Quante richieste restano nella finestra attuale.', 'How many requests remain in the current window.'),
  h('RateLimit-Reset', 'response', '30', 'Fra quanti secondi la finestra si azzera.', 'In how many seconds the window resets.'),
];
