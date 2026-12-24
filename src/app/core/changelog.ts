// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/** Tipo di una voce: determina il badge e il filtro della pagina Novità. */
export type ChangeKind = 'new-tool' | 'feature' | 'improvement' | 'fix';

export interface ChangeEntry {
  kind: ChangeKind;
  it: string;
  en: string;
  /** Strumenti coinvolti: diventano link, con il nome preso dal registry. Per `new-tool` sono gli strumenti nuovi. */
  toolIds?: readonly string[];
  /** Numeri delle issue GitHub collegate. */
  issues?: readonly number[];
}

export interface ChangelogVersion {
  /** Solo il giorno, AAAA-MM-GG (mai l'ora). */
  date: string;
  title: { it: string; en: string };
  entries: readonly ChangeEntry[];
}

/** Novità del sito, dalla più recente. Testi per gli utenti, non per gli sviluppatori. */
export const CHANGELOG: readonly ChangelogVersion[] = [
  {
    date: '2026-12-24',
    title: { it: 'Strumenti nuovi per sviluppo, siti web, CSV, JSON, email, PDF, immagini e stampa', en: 'New tools for development, websites, CSV, JSON, email, PDF, images and printing' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: aree, perimetri, volumi e superfici di 20 figure, con formule e calcolo inverso.',
        en: 'New tool: areas, perimeters, volumes and surfaces of 20 shapes, with formulas and reverse calculation.',
        toolIds: ['geometry-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolo delle proporzioni, regola del tre diretta, inversa e composta e riparto proporzionale al centesimo.',
        en: 'New tool: proportion calculator with direct, inverse and compound rule of three and proportional splits to the cent.',
        toolIds: ['proportion-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo risolutore di equazioni fino al terzo grado e di sistemi 2×2 e 3×3, con soluzioni esatte e passaggi.',
        en: 'New solver for equations up to degree three and 2×2 and 3×3 systems, with exact solutions and steps.',
        toolIds: ['equation-solver'],
      },
      {
        kind: 'new-tool',
        it: 'Nuova calcolatrice di frazioni: operazioni con numeri misti, semplificazione e decimali periodici, con i passaggi.',
        en: 'New fraction calculator: mixed number operations, simplification and repeating decimals, with steps.',
        toolIds: ['fraction-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Fattori primi, MCD e mcm: scomposizione, divisori e numeri primi in un intervallo, fino a 10^18.',
        en: 'Prime factors, GCD and LCM: factorization, divisors and primes in a range, up to 10^18.',
        toolIds: ['prime-factorization'],
      },
      {
        kind: 'new-tool',
        it: 'Calcolatrice di matrici: determinante, inversa, rango e riduzione a gradini con frazioni esatte e passaggi.',
        en: 'Matrix calculator: determinant, inverse, rank and row reduction with exact fractions and row operations.',
        toolIds: ['matrix-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: scopri cos\'è davvero un file e se il nome inganna.',
        en: 'New tool: find out what a file really is and whether its name is misleading.',
        toolIds: ['file-type-checker'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: genera e verifica l\'attributo integrity per script e fogli di stile.',
        en: 'New tool: generate and verify the integrity attribute for scripts and stylesheets.',
        toolIds: ['sri-hash-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo generatore di Content-Security-Policy: costruiscila, controlla gli errori e calcola gli hash degli script inline.',
        en: 'New Content-Security-Policy generator: build it, check for mistakes and hash your inline scripts.',
        toolIds: ['csp-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo simulatore di daltonismo: guarda immagini e palette come le vede chi è daltonico e scopri i colori che si confondono.',
        en: 'New color blindness simulator: see images and palettes as colour-blind people do and spot confusable colours.',
        toolIds: ['color-blindness-simulator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo generatore di forme CSS: angoli asimmetrici, blob, onde SVG e ritagli clip-path.',
        en: 'New CSS shape generator: asymmetric corners, blobs, SVG waves and clip-path cut-outs.',
        toolIds: ['css-shape-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo generatore di easing CSS: curve cubic-bezier, molle e rimbalzi con anteprima animata.',
        en: 'New CSS easing generator: cubic-bezier curves, springs and bounces with animated preview.',
        toolIds: ['css-easing-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di firma email con quattro modelli, anteprima e copia pronta per la posta.',
        en: 'New tool: email signature generator with four templates, a preview and ready-to-paste copy.',
        toolIds: ['email-signature-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolatore di specificità CSS per capire quale selettore prevale e perché.',
        en: 'New tool: CSS specificity calculator to see which selector wins and why.',
        toolIds: ['css-specificity'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo generatore di dati strutturati: compila il modulo e copia il codice JSON-LD per la tua pagina.',
        en: 'New structured data generator: fill in the form and copy the JSON-LD code for your page.',
        toolIds: ['schema-org-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo generatore di meta tag: titolo, descrizione, anteprime e codice pronto da incollare.',
        en: 'New meta tag generator: title, description, previews and code ready to paste.',
        toolIds: ['meta-tag-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di redirect per Apache, nginx, Cloudflare e Netlify, con controllo di catene, cicli e doppioni.',
        en: 'New tool: redirect generator for Apache, nginx, Cloudflare and Netlify, with checks for chains, loops and duplicates.',
        toolIds: ['redirect-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di tag hreflang, con controllo dei codici lingua e paese e verifica dei link di ritorno in una sitemap.',
        en: 'New tool: hreflang tag generator, with language and country code checks and return link verification for sitemaps.',
        toolIds: ['hreflang-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: componi e controlla il file di configurazione di SSH con host, salti e inoltri di porte.',
        en: 'New: build and check your SSH configuration file with hosts, jumps and port forwards.',
        toolIds: ['ssh-config-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: crea i file systemd per far partire un programma da solo, anche a orari prestabiliti.',
        en: 'New: create the systemd files to run a program automatically, also on a schedule.',
        toolIds: ['systemd-unit-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: tabella di verità con forma semplificata e confronto tra due espressioni logiche.',
        en: 'New tool: truth table with simplified form and comparison of two logic expressions.',
        toolIds: ['truth-table'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: premi un tasto e scopri i suoi codici, con il codice pronto da copiare.',
        en: 'New tool: press a key and see its codes, with code ready to copy.',
        toolIds: ['keycode-info'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: visualizzatore ASN.1 per guardare dentro certificati, chiavi e altri file DER o PEM.',
        en: 'New tool: ASN.1 viewer to look inside certificates, keys and other DER or PEM files.',
        toolIds: ['asn1-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: leggi dati CBOR e MessagePack come JSON e notazione diagnostica, e crea i byte partendo da un JSON.',
        en: 'New tool: read CBOR and MessagePack data as JSON and diagnostic notation, and produce the bytes from JSON.',
        toolIds: ['cbor-msgpack-decoder'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: convertitore tra chiavi JWK e PEM, anche per interi JWKS, con calcolo dell\'impronta.',
        en: 'New tool: converter between JWK and PEM keys, including whole JWKS sets, with thumbprint calculation.',
        toolIds: ['jwk-pem-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: decoder SAML per leggere richieste e risposte di accesso unico, con scadenze, attributi e avvisi sulla firma.',
        en: 'New tool: SAML decoder to read single sign-on requests and responses, with expiry times, attributes and signature warnings.',
        toolIds: ['saml-decoder'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcola CRC e checksum e verifica le cifre di controllo.',
        en: 'New tool: compute CRCs and checksums and verify check digits.',
        toolIds: ['checksum-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: genera il testo di una licenza software con anno e nome.',
        en: 'New tool: generate a software license text with year and name.',
        toolIds: ['license-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: disegna l’albero delle cartelle di un progetto, pronto da incollare nel README.',
        en: 'New: draw your project’s folder tree, ready to paste into a README.',
        toolIds: ['directory-tree-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: converti HTML e SVG in JSX per React, anche come componente pronto.',
        en: 'New: convert HTML and SVG to JSX for React, even as a ready component.',
        toolIds: ['html-to-jsx'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: appiattisci un JSON annidato in percorsi e ricostruiscilo.',
        en: 'New tool: flatten nested JSON into paths and rebuild it.',
        toolIds: ['json-flatten'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: applica o genera JSON Patch e Merge Patch fra due documenti.',
        en: 'New tool: apply or generate JSON Patch and Merge Patch between two documents.',
        toolIds: ['json-patch-apply'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: apri diff e patch git, guardali affiancati e applica le modifiche a un testo.',
        en: 'New: open diffs and git patches, read them side by side and apply the changes to a text.',
        toolIds: ['diff-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: analizza i file HAR del browser e scaricane una copia senza cookie, credenziali e contenuti.',
        en: 'New: analyze browser HAR files and download a copy without cookies, credentials and bodies.',
        toolIds: ['har-analyzer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: ripartisci le spese condominiali per millesimi.',
        en: 'New tool: split condominium expenses by millesimal shares.',
        toolIds: ['ripartizione-spese-condominio'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: crea il codice QR che compila un bonifico SEPA.',
        en: 'New tool: create a QR code that fills in a SEPA credit transfer.',
        toolIds: ['qr-bonifico'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento per nascondere i dati personali in un testo prima di condividerlo, con ripristino.',
        en: 'New tool to hide personal data in a text before sharing it, with restore.',
        toolIds: ['text-anonymizer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo editor di sottotitoli: sincronizza, converti, unisci e controlla file SRT, VTT e SBV.',
        en: 'New subtitle editor: sync, convert, merge and check SRT, VTT and SBV files.',
        toolIds: ['subtitle-editor'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calendario da stampare in PDF, mensile o annuale, con numeri di settimana, festività italiane ed eventi tuoi.',
        en: 'New tool: printable PDF calendar, monthly or yearly, with week numbers, Italian holidays and your own events.',
        toolIds: ['printable-calendar'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: fogli da stampare in PDF (righe, quadretti, puntinato, isometrico, pentagramma, millimetrata, Cornell) con misure esatte.',
        en: 'New tool: printable PDF paper (lined, squared, dot grid, isometric, music staff, graph, Cornell) with exact measurements.',
        toolIds: ['printable-paper'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo convertitore da HTML a Markdown: incolli da web, Word o Google Docs.',
        en: 'New HTML to Markdown converter: paste from the web, Word or Google Docs.',
        toolIds: ['html-to-markdown'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento per stampare fototessere: più copie su un foglio 10×15, 13×18 o A4, con guide di taglio.',
        en: 'New ID photo print tool: several copies on a 10×15, 13×18 or A4 sheet, with cutting guides.',
        toolIds: ['photo-print-sheet'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: confronta due immagini con cursore, sovrapposizione e differenze evidenziate.',
        en: 'New tool: compare two images with a slider, an overlay and highlighted differences.',
        toolIds: ['image-compare'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: dividi immagine in righe e colonne o in riquadri, con griglie per il profilo e download in ZIP.',
        en: 'New tool: split an image into rows and columns or tiles, with profile grid presets and ZIP download.',
        toolIds: ['image-split'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: Crea GIF animata, per trasformare le tue immagini in un\'animazione.',
        en: 'New: GIF maker, to turn your pictures into an animation.',
        toolIds: ['gif-maker'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: Poster su più fogli, per stampare in grande un PDF o un\'immagine e incollare i fogli.',
        en: 'New: Poster printer, to print a PDF or picture large and glue the sheets together.',
        toolIds: ['pdf-poster'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento per confrontare due PDF: testo, aspetto e pagine aggiunte o tolte.',
        en: 'New tool to compare two PDFs: text, appearance and added or removed pages.',
        toolIds: ['pdf-compare'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo lettore di file ICS: eventi in tabella, ripetizioni spiegate in parole e CSV.',
        en: 'New ICS file viewer: events in a table, repetitions explained in words and CSV.',
        toolIds: ['ics-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: aggiungi la carta intestata o un timbro da un PDF alle pagine di un altro.',
        en: 'New tool: add a letterhead or stamp from one PDF to the pages of another.',
        toolIds: ['pdf-overlay'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: dividi un PDF per segnalibri, per peso massimo o alle pagine vuote.',
        en: 'New tool: split a PDF by bookmarks, by maximum size or at blank pages.',
        toolIds: ['pdf-split'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: convertitore di rubriche da .vcf a CSV (Google, Outlook) e da CSV a .vcf, con unione dei doppioni.',
        en: 'New tool: address book converter from .vcf to CSV (Google, Outlook) and from CSV to .vcf, with duplicate merging.',
        toolIds: ['vcf-csv-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: lettore di email .eml con allegati, intestazioni, percorso del messaggio e immagini remote bloccate.',
        en: 'New tool: .eml email viewer with attachments, headers, delivery path and remote images blocked.',
        toolIds: ['eml-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: convertitore JSONL (NDJSON), array JSON e CSV, con righe errate segnalate e statistiche dei campi.',
        en: 'New tool: JSONL (NDJSON), JSON array and CSV converter, with bad lines reported and field statistics.',
        toolIds: ['jsonl-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: da CSV a SQL, con CREATE TABLE e INSERT per quattro database e tipi riconosciuti dai dati.',
        en: 'New tool: CSV to SQL, with CREATE TABLE and INSERT for four databases and types detected from the data.',
        toolIds: ['csv-to-sql'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: unione, divisione e join di file CSV, con scarico in CSV o ZIP.',
        en: 'New tool: merge, split and join CSV files, downloading a CSV or a ZIP.',
        toolIds: ['csv-merge-split'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: editor CSV a tabella, con filtri, ordinamento, doppioni, trova e sostituisci e annulla.',
        en: 'New tool: a table CSV editor with filters, sorting, duplicate removal, find and replace and undo.',
        toolIds: ['csv-editor'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: Ripara JSON, per correggere un JSON rotto e vedere riga per riga cosa è stato cambiato.',
        en: 'New: JSON repair, to fix broken JSON and see line by line what changed.',
        toolIds: ['json-repair'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo: validatore JSON Schema, per controllare un documento contro il suo schema e vedere dove sbaglia.',
        en: 'New: JSON Schema validator, to check a document against its schema and see where it fails.',
        toolIds: ['json-schema-validator'],
      },
    ],
  },
  {
    date: '2026-12-23',
    title: { it: 'Dodici strumenti nuovi, ruota della fortuna e tombola', en: 'Twelve new tools, a prize wheel and 90-ball bingo' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: analizzatore di user-agent, con browser, sistema operativo, dispositivo e bot, anche per molte righe di log con conteggi.',
        en: 'New tool: user-agent parser, with browser, operating system, device and bots, also for many log lines with counts.',
        toolIds: ['user-agent-parser'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: riferimento HTTP con tutti i codici di stato, i tipi MIME e le estensioni, le intestazioni e i metodi, con ricerca.',
        en: 'New tool: HTTP reference with all status codes, MIME types and extensions, headers and methods, with search.',
        toolIds: ['http-reference'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: codifica e decodifica Base32, Base58, Base58Check, Ascii85, Z85 e Base16 di testo, byte in esadecimale e file, con errori che indicano il carattere sbagliato.',
        en: 'New tool: encode and decode Base32, Base58, Base58Check, Ascii85, Z85 and Base16 from text, hex bytes and files, with errors that point to the wrong character.',
        toolIds: ['base-n-encoder'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: visualizzatore esadecimale con ricerca, vai a offset, riconoscimento del tipo di file e valore dei byte selezionati come numeri e stringhe.',
        en: 'New tool: hex viewer with search, go to offset, file type detection and the value of selected bytes as numbers and strings.',
        toolIds: ['hex-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: scatta foto con la webcam, con scelta della fotocamera, specchio, timer, PNG, JPG o WebP e galleria da scaricare in ZIP; tutto nel browser.',
        en: 'New tool: take photos with your webcam, with camera choice, mirror, timer, PNG, JPG or WebP and a gallery to download as ZIP; all in your browser.',
        toolIds: ['webcam-photo'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: immagini segnaposto con dimensioni, colori e testo a scelta, controllo del contrasto, data URI e snippet HTML, e serie di dimensioni in uno ZIP.',
        en: 'New tool: placeholder images with the size, colors and text you choose, contrast check, data URI and HTML snippet, and a series of sizes in a ZIP.',
        toolIds: ['placeholder-image-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di layout CSS Grid e Flexbox con anteprima live e codice CSS e HTML da copiare.',
        en: 'New tool: CSS Grid and Flexbox layout generator with a live preview and CSS and HTML code to copy.',
        toolIds: ['css-layout-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: tester di pattern glob e di intervalli semver, con evidenza di cosa corrisponde, versione massima e motivo di ogni esclusione.',
        en: 'New tool: glob pattern and semver range tester, showing what matches, the highest version and the reason for each exclusion.',
        toolIds: ['glob-semver-tester'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolatore di ritmo di corsa con tempo, distanza e velocità, tabella dei passaggi ogni km o miglio e stima del tempo su altre distanze.',
        en: 'New tool: running pace calculator with time, distance and speed, a splits table every km or mile and a time estimate for other distances.',
        toolIds: ['pace-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: indice di leggibilità con Gulpease, Flesch e Flesch-Kincaid, tempi di lettura e parlato, frasi lunghe evidenziate e parole più frequenti.',
        en: 'New tool: readability score with Gulpease, Flesch and Flesch-Kincaid, reading and speaking time, highlighted long sentences and most frequent words.',
        toolIds: ['readability-score'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: testo in 14 stili Unicode (grassetto, corsivo, gotico, cerchiato, capovolto, barrato…) da copiare, con avviso sull\'accessibilità.',
        en: 'New tool: text in 14 Unicode styles (bold, italic, gothic, circled, upside-down, strikethrough…) to copy, with an accessibility warning.',
        toolIds: ['fancy-text-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: ASCII art da testo con tre font a blocchi, riempimento a scelta, a capo automatico e download in .txt o PNG.',
        en: 'New tool: text to ASCII art with three block fonts, custom fill, automatic wrapping and .txt or PNG download.',
        toolIds: ['ascii-art-text'],
      },
      {
        kind: 'feature',
        it: 'Numeri casuali e sorteggi: ruota della fortuna con nomi e pesi, e tombola con il tabellone dei 90 numeri.',
        en: 'Random numbers and draws: a wheel of names with weights, and 90-ball bingo with its board.',
        toolIds: ['random-number-generator'],
      },
      {
        kind: 'feature',
        it: 'Calcolo date ed età: giorno della settimana di nascita, segno zodiacale, anno cinese e differenza di età tra due persone. Nei fusi orari c\'è l\'orologio in tempo reale.',
        en: 'Date and age calculator: weekday of birth, zodiac sign, Chinese year and the age difference between two people. The time zone converter has a live clock.',
        toolIds: ['date-calculator', 'timezone-converter'],
      },
    ],
  },
  {
    date: '2026-12-22',
    title: { it: 'Ricerca più intelligente e strumenti subito a portata di mano', en: 'Smarter search and tools within easy reach' },
    entries: [
      {
        kind: 'improvement',
        it: 'La ricerca capisce sinonimi, parole attaccate e piccoli errori di battitura («comprimere pdf», «qrcode», «pasword») e mette per primo lo strumento più adatto.',
        en: 'Search understands synonyms, joined words and small typos (“shrink pdf”, “qrcode”, “pasword”) and puts the best match first.',
      },
      {
        kind: 'improvement',
        it: 'Pagine degli strumenti riordinate: i campi vengono prima, stampa e «Copia link» dopo il risultato. Su telefono si inizia quasi sempre senza scorrere.',
        en: 'Tool pages reordered: the fields come first, print and “Copy link” after the result. On phones you can almost always start without scrolling.',
      },
      {
        kind: 'improvement',
        it: 'Gli errori JSON sono spiegati in italiano, con che cosa correggere, e compaiono sopra l\'editor.',
        en: 'JSON errors are explained in plain words, with what to fix, and appear above the editor.',
        toolIds: ['json-viewer', 'json-formatter'],
      },
      {
        kind: 'improvement',
        it: 'Bordi dei campi più visibili, testo dei campi più grande su telefono e messaggi d\'errore più leggibili nel tema scuro.',
        en: 'Clearer field borders, larger field text on phones and more readable error messages in the dark theme.',
      },
      {
        kind: 'feature',
        it: 'Se un indirizzo non esiste, ora una pagina lo dice e propone gli strumenti più simili.',
        en: 'When an address does not exist, a page now says so and suggests the closest tools.',
      },
    ],
  },
  {
    date: '2026-12-21',
    title: { it: 'Sei strumenti nuovi, oscuramento e metadati PDF più sicuri', en: 'Six new tools, safer PDF redaction and metadata removal' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: registratore audio dal microfono con pausa, livello in tempo reale, anteprima e download (anche in WAV), tutto nel browser.',
        en: 'New tool: audio recorder from the microphone with pause, live level, preview and download (WAV too), all in your browser.',
        toolIds: ['audio-recorder'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: minificatore e formattatore di CSS e HTML, con byte risparmiati, indentazione a scelta, copia e download.',
        en: 'New tool: CSS and HTML minifier and beautifier with bytes saved, a choice of indentation, copy and download.',
        toolIds: ['code-minifier'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di eventi .ics (fuso orario, promemoria, ripetizione) e di contatti .vcf (vCard 3.0 e 4.0), con anteprima, copia e download.',
        en: 'New tool: generator of .ics events (time zone, reminder, repetition) and .vcf contacts (vCard 3.0 and 4.0), with preview, copy and download.',
        toolIds: ['ics-vcard-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: convertitore tra TOML, INI, .properties, .env e JSON, con chiavi annidate ed errori con numero di riga.',
        en: 'New tool: converter between TOML, INI, .properties, .env and JSON, with nested keys and line-numbered errors.',
        toolIds: ['config-format-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: collage di foto con layout a griglia e a strisce, proporzioni per i social, spaziatura, angoli arrotondati e sfondo, con esportazione in PNG, JPG o WebP.',
        en: 'New tool: photo collage with grid and strip layouts, social aspect ratios, spacing, rounded corners and background, exported as PNG, JPG or WebP.',
        toolIds: ['photo-collage'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: registratore dello schermo con audio del sistema e microfono, pausa, anteprima e download in WebM o MP4, tutto nel browser.',
        en: 'New tool: screen recorder with system and microphone audio, pause, preview and download as WebM or MP4, all in your browser.',
        toolIds: ['screen-recorder'],
      },
      {
        kind: 'fix',
        it: 'Oscurare un PDF: la ricerca del testo calcolava la posizione dei caratteri come se fossero tutti larghi uguali, quindi con cifre o lettere larghe il rettangolo poteva lasciare leggibile la fine della parola (per esempio le ultime cifre di un numero di conto). Ora misura ogni carattere, aggiunge un margine e trova anche le parole spezzate in due pezzi. Se avete oscurato un PDF con la ricerca, riaprite il file scaricato e controllate che non resti nulla di leggibile, oppure rifatelo.',
        en: 'Redact a PDF: text search placed characters as if they all had the same width, so with digits or wide letters the box could leave the end of the word readable (for example the last digits of an account number). It now measures each character, adds a margin and also finds words split in two pieces. If you redacted a PDF using search, open the downloaded file and check that nothing is left readable, or redact it again.',
        toolIds: ['pdf-redact'],
      },
      {
        kind: 'fix',
        it: 'Metadati PDF: «Rimuovi tutti i metadati» toglieva il collegamento ai metadati XMP ma li lasciava dentro il file, leggibili con un editor di testo, insieme ai dati di salvataggi precedenti (per esempio un vecchio autore). Ora vengono eliminati davvero, anche quelli di pagine e immagini. Anche i segnalibri tolti o sostituiti non restano più nel file. Se avete ripulito un PDF prima di condividerlo, rifate la pulizia sul file originale.',
        en: 'PDF metadata: "Remove all metadata" removed the link to the XMP metadata but left it inside the file, readable with a text editor, together with data from earlier saves (for example an old author). It is now really deleted, including the metadata of pages and images. Bookmarks you remove or replace no longer stay in the file either. If you cleaned a PDF before sharing it, clean the original file again.',
        toolIds: ['pdf-metadata', 'pdf-bookmarks'],
      },
      {
        kind: 'fix',
        it: 'Sul sito in inglese i file scaricati hanno nomi in inglese (per esempio «-protected.pdf» invece di «-protetto.pdf») in tutti gli strumenti PDF e in quelli che scaricano ZIP, testo, CSV o calendari. Sul sito in italiano non cambia nulla.',
        en: 'On the English site downloaded files now have English names (for example "-protected.pdf" instead of "-protetto.pdf") in all PDF tools and in the tools that download ZIP, text, CSV or calendar files. Nothing changes on the Italian site.',
        toolIds: ['pdf-protect', 'pdf-compress', 'pdf-redact', 'pdf-images', 'image-resizer', 'image-rotate-flip'],
      },
      {
        kind: 'fix',
        it: 'Scadenze fatture: nel file .ics per il calendario i punti e virgola nei testi (per esempio nel riferimento della fattura) non erano protetti come richiede il formato, e alcuni calendari potevano leggere male la voce.',
        en: 'Invoice due dates: in the .ics calendar file, semicolons in the text (for example in the invoice reference) were not escaped as the format requires, so some calendars could misread the entry.',
        toolIds: ['scadenze-fatture'],
      },
    ],
  },
  {
    date: '2026-12-20',
    title: { it: 'PDF protetti che si aprono sempre', en: 'Protected PDFs that always open' },
    entries: [
      {
        kind: 'fix',
        it: 'Proteggere un PDF con password: circa un file su 20 non si apriva con la password giusta, o si apriva con le pagine vuote, perché la chiave era calcolata in modo leggermente diverso da quello dei lettori. Ora coincide sempre. Se un PDF protetto in passato non si apre, proteggi di nuovo l\'originale.',
        en: 'Protect a PDF with a password: about one file in 20 did not open with the right password, or opened with blank pages, because the key was computed slightly differently from PDF readers. Now it always matches. If a PDF you protected before does not open, protect the original again.',
        toolIds: ['pdf-protect'],
      },
    ],
  },
  {
    date: '2026-12-09',
    title: { it: 'Il lettore QR legge anche Data Matrix e codici a barre', en: 'The QR reader now reads Data Matrix and barcodes too' },
    entries: [
      {
        kind: 'feature',
        it: 'Il lettore di codici QR ora legge anche Data Matrix (come quelli delle etichette di spedizione), Aztec, PDF417, MaxiCode e i codici a barre EAN, UPC, Code 128, Code 39 e ITF, da immagine o fotocamera, e mostra il formato letto. Tutto resta nel browser.',
        en: 'The QR code reader now also reads Data Matrix (like the ones on shipping labels), Aztec, PDF417, MaxiCode and EAN, UPC, Code 128, Code 39 and ITF barcodes, from an image or the camera, and shows the format read. Everything stays in the browser.',
        toolIds: ['qr-code-reader'],
      },
      {
        kind: 'improvement',
        it: 'Il convertitore lire euro ha una tabella con gli importi più cercati, da 1 milione a 1 miliardo di lire, e la guida delle scadenze fatture spiega il DFFM con un esempio.',
        en: 'The lire to euro converter has a table of the most searched amounts, from 1 million to 1 billion lire, and the invoice due dates guide explains DFFM with an example.',
        toolIds: ['convertitore-lire-euro', 'scadenze-fatture'],
      },
    ],
  },
  {
    date: '2026-12-08',
    title: { it: 'Dieci nuovi strumenti: TFR, forfettario, ravvedimento, media di laurea, JWT, JSON in codice, passphrase, margine, fatture e tabelle Markdown', en: 'Ten new tools: TFR, flat-rate regime, ravvedimento, grade average, JWT, JSON to code, passphrases, margin, invoices and Markdown tables' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolo del TFR con quota annua al netto dello 0,50%, rivalutazione anno per anno, imposta sostitutiva, anticipi e netto indicativo.',
        en: 'New tool: Italian TFR (severance pay) calculator with the annual quota net of the 0.50% contribution, year-by-year revaluation, substitute tax, advances and indicative net.',
        toolIds: ['calcolo-tfr'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolo del regime forfettario con coefficienti per attività, imposta sostitutiva al 5% o 15%, contributi INPS e netto ogni 100 € fatturati.',
        en: 'New tool: Italian flat-rate regime calculator with coefficients by activity, 5% or 15% substitute tax, INPS contributions and net per 100 € invoiced.',
        toolIds: ['calcolo-forfettario'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolo del ravvedimento operoso con le sanzioni del D.Lgs. 87/2024 (e quelle precedenti per le scadenze fino al 31/8/2024), interessi legali per periodi e totale.',
        en: 'New tool: ravvedimento operoso calculator with the Legislative Decree 87/2024 penalties (and the previous ones for due dates up to 31/8/2024), statutory interest by period and total.',
        toolIds: ['ravvedimento-operoso'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: media ponderata e aritmetica degli esami, base in 110, simulatore del voto di laurea e media necessaria negli esami mancanti.',
        en: 'New tool: weighted and plain exam averages, out-of-110 base, graduation mark simulator and the average needed in the remaining exams.',
        toolIds: ['media-voti-laurea'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di JWT con firma HS256, HS384, HS512, RS256 ed ES256, claim comuni e coppia di chiavi di prova, tutto nel browser.',
        en: 'New tool: JWT generator signing with HS256, HS384, HS512, RS256 and ES256, with common claims and a test key pair, all in your browser.',
        toolIds: ['jwt-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: da JSON a strutture dati per Go, Python, Java, Kotlin, C# e Rust, con annidamenti, campi opzionali, interi e decimali.',
        en: 'New tool: JSON to data structures for Go, Python, Java, Kotlin, C# and Rust, with nesting, optional fields, integers and decimals.',
        toolIds: ['json-to-code'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di passphrase in stile diceware, con parole casuali in italiano o inglese, entropia in bit e tempo stimato per forzarle.',
        en: 'New tool: diceware-style passphrase generator with random words in Italian or English, entropy in bits and the estimated time to crack them.',
        toolIds: ['passphrase-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolatore di margine e ricarico con tabella di scenari, sconto massimo, punto di pareggio e prezzo ivato.',
        en: 'New tool: margin and markup calculator with a scenario table, maximum discount, break-even point and price with VAT.',
        toolIds: ['margin-markup-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di fatture, preventivi e ricevute in PDF, con totali in centesimi interi e IVA per aliquota; il PDF si crea nel browser.',
        en: 'New tool: invoice, quote and receipt PDF generator with totals in whole cents and VAT by rate; the PDF is built in your browser.',
        toolIds: ['invoice-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di tabelle Markdown con griglia modificabile, incolla da Excel, CSV, TSV e HTML e conversione inversa in CSV.',
        en: 'New tool: Markdown table generator with an editable grid, paste from Excel, CSV, TSV and HTML and conversion back to CSV.',
        toolIds: ['markdown-table-generator'],
      },
      {
        kind: 'improvement',
        it: 'Guida «Come si usa» e domande frequenti per numeri in lettere, calcolo date, htpasswd, convertitore curl, giorni lavorativi e TOTP.',
        en: '"How to" guides and FAQs for numbers in words, date calculator, htpasswd, curl converter, working days and TOTP.',
        toolIds: ['numeri-in-lettere', 'date-calculator', 'htpasswd-generator', 'curl-converter', 'calcolo-giorni-lavorativi', 'totp-generator'],
      },
    ],
  },
  {
    date: '2026-12-06',
    title: { it: 'Ponti sempre aperti sull’anno in corso e date più ordinate', en: 'Bridge days open on the current year, and tidier dates' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di ID casuali in stile nanoid, con alfabeti pronti o personalizzati, entropia in bit e stima della probabilità di collisione.',
        en: 'New tool: nanoid-style random ID generator with ready-made or custom alphabets, entropy in bits and an estimate of the collision probability.',
        toolIds: ['random-id-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di palette con armonie, scala di sfumature 50-900, contrasto WCAG su bianco e nero ed esportazione in variabili CSS, JSON e Tailwind.',
        en: 'New tool: palette generator with harmonies, a 50-900 shade scale, WCAG contrast on white and black and export to CSS variables, JSON and Tailwind.',
        toolIds: ['color-palette-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: da JSON a tipi TypeScript, con interface o type, campi opzionali, null, unioni di oggetti, readonly ed export.',
        en: 'New tool: JSON to TypeScript types, with interface or type, optional fields, null, object unions, readonly and export.',
        toolIds: ['json-to-typescript'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: tabella ASCII con ricerca, copia di caratteri e valori e convertitore tra caratteri e codici Unicode con byte UTF-8.',
        en: 'New tool: ASCII table with search, copy of characters and values, and a converter between characters and Unicode codes with UTF-8 bytes.',
        toolIds: ['ascii-table'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: calcolatore BMI con classe OMS, peso nella norma e fabbisogno calorico giornaliero, in kg e cm o in libbre, piedi e pollici.',
        en: 'New tool: BMI calculator with the WHO class, healthy weight range and daily calorie needs, in kg and cm or in pounds, feet and inches.',
        toolIds: ['bmi-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: taglia e unisci file audio con forma d\'onda, anteprima, dissolvenze e normalizzazione; il risultato è un WAV a 16 bit, tutto nel browser.',
        en: 'New tool: trim and merge audio files with waveform, preview, fades and normalization; the result is a 16-bit WAV, all in your browser.',
        toolIds: ['audio-trim-merge'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: immagine in Base64 e data URL con snippet pronti per HTML, CSS e Markdown, e anche il percorso inverso con anteprima e download.',
        en: 'New tool: image to Base64 and data URL with ready-made HTML, CSS and Markdown snippets, plus the reverse direction with preview and download.',
        toolIds: ['image-base64'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: ruota e specchia più immagini in blocco, con anteprima, cambio di formato e download in ZIP.',
        en: 'New tool: rotate and flip several images in bulk, with preview, format conversion and ZIP download.',
        toolIds: ['image-rotate-flip'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: ridimensiona più immagini in pixel, percentuale o con preset per social e web, con anteprima e download in ZIP.',
        en: 'New tool: resize several images by pixels, percentage or social and web presets, with preview and ZIP download.',
        toolIds: ['image-resizer'],
      },
      {
        kind: 'improvement',
        it: 'Calendario festività e ponti: aprendo lo strumento si vede subito l\'anno in corso, con l\'elenco degli anni in cima, senza passare da una pagina intermedia.',
        en: 'Italian holidays and bridge days: opening the tool shows the current year straight away, with the list of years at the top, with no page in between.',
        toolIds: ['ponti-e-festivita'],
      },
      {
        kind: 'fix',
        it: 'Conto alla rovescia: aggiunte San Francesco (4 ottobre, festa nazionale dal 2026), Ognissanti e Immacolata. Nel file .ics il punto e virgola nei testi ora è protetto correttamente.',
        en: 'Countdown: added St Francis (4 October, a national holiday from 2026), All Saints and the Immaculate Conception. In the .ics file the semicolon in texts is now escaped correctly.',
        toolIds: ['countdown'],
      },
      {
        kind: 'improvement',
        it: 'Campi data più coerenti nel tema scuro (giorni lavorativi, generatore di codice fiscale, dati finti): stessa altezza, bordo e icona degli altri campi, con il pulsante «Oggi» che va a capo sul telefono.',
        en: 'More consistent date fields in dark mode (working days, tax code generator, fake data): same height, border and icon as the other fields, with the "Today" button wrapping on phones.',
        toolIds: ['calcolo-giorni-lavorativi'],
      },
    ],
  },
  {
    date: '2026-12-02',
    title: { it: 'Ponti e festività, e San Francesco dal 2026', en: 'Bridge days and holidays, and St Francis from 2026' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Calendario festività e ponti»: una pagina per ogni anno (ponti e festività 2027, 2028…) con le festività italiane e il giorno della settimana, quando cade Pasqua, i ponti migliori, quanti giorni di ferie servono per più giorni liberi e i giorni lavorativi di ogni mese. Scarichi il calendario .ics o lo stampi su A4.',
        en: 'New tool "Italian holidays and bridge days": a page for each year (2027, 2028…) with the Italian public holidays and their weekday, when Easter falls, the best bridge days, how many leave days you need for a longer break and the working days of each month. Download the .ics calendar or print it on A4.',
        toolIds: ['ponti-e-festivita'],
      },
      {
        kind: 'fix',
        it: 'Giorni lavorativi: dal 2026 il 4 ottobre (San Francesco d\'Assisi) è festa nazionale (Legge 151/2025) e non viene più contato come giorno lavorativo. Gli anni precedenti non cambiano.',
        en: 'Working days: from 2026, 4 October (St Francis of Assisi) is a national holiday (Law 151/2025) and is no longer counted as a working day. Earlier years are unchanged.',
        toolIds: ['calcolo-giorni-lavorativi'],
      },
    ],
  },
  {
    date: '2026-11-30',
    title: { it: 'Da app.config a appsettings.json', en: 'From app.config to appsettings.json' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Da app.config a appsettings.json»: converti un app.config o web.config di .NET Framework per .NET moderno, con appSettings, stringhe di connessione (anche connections.config), CORS, posta e sezioni personalizzate, e l\'elenco di ciò che va migrato a mano.',
        en: 'New tool "app.config to appsettings.json": convert a .NET Framework app.config or web.config for modern .NET, with appSettings, connection strings (connections.config too), CORS, mail and custom sections, and a list of what must be migrated by hand.',
        toolIds: ['config-to-appsettings'],
      },
    ],
  },
  {
    date: '2026-11-26',
    title: { it: 'Nuovi strumenti per sviluppatori e PDF', en: 'New tools for developers and PDF' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Allegati PDF»: allega file a un PDF e guarda, estrai o rimuovi gli allegati che contiene già.',
        en: 'New tool "PDF attachments": attach files to a PDF and view, extract or remove the attachments it already holds.',
        toolIds: ['pdf-attachments'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Segnalibri PDF»: aggiungi, modifica e riordina l\'indice di un PDF (titolo, pagina, livello), importa i segnalibri esistenti e scarica il file nuovo.',
        en: 'New tool "PDF bookmarks": add, edit and reorder the outline of a PDF (title, page, level), import the existing bookmarks and download the new file.',
        toolIds: ['pdf-bookmarks'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: confronto di file .env, .properties e .ini, con chiavi aggiunte, rimosse e cambiate e valori mascherati di default.',
        en: 'New tool: .env, .properties and .ini file diff, with added, removed and changed keys and values masked by default.',
        toolIds: ['env-diff'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: analizzatore di log di accesso nginx e Apache, con richieste, IP, URL principali, codici di stato, bot e traffico per ora, tutto nel browser.',
        en: 'New tool: nginx and Apache access log analyzer, with requests, IPs, top URLs, status codes, bots and hourly traffic, all in your browser.',
        toolIds: ['access-log-analyzer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di robots.txt e sitemap.xml, con il blocco dei crawler di addestramento AI e il controllo degli errori comuni.',
        en: 'New tool: robots.txt and sitemap.xml generator, with AI training crawler blocking and checks for common mistakes.',
        toolIds: ['robots-txt-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: generatore di .gitignore e .editorconfig, con modelli per i linguaggi, i framework, gli editor e i sistemi più usati, uniti senza righe doppie.',
        en: 'New tool: .gitignore and .editorconfig generator, with templates for the most used languages, frameworks, editors and systems, merged without duplicate lines.',
        toolIds: ['gitignore-generator'],
      },
    ],
  },
  {
    date: '2026-11-23',
    title: { it: 'Strumenti per l\'Italia anche in inglese', en: 'Tools for Italy, now in English' },
    entries: [
      {
        kind: 'feature',
        it: 'Gli strumenti per l\'Italia (codice fiscale, IBAN e partita IVA, fattura elettronica, calcoli di IVA, ritenuta, mutuo e giorni lavorativi, numeri in lettere, lire-euro e scadenze delle fatture) hanno ora anche la versione inglese, per chi vive o lavora in Italia senza parlare italiano.',
        en: 'The tools for Italy (tax code, IBAN and VAT number, e-invoice viewer, VAT, withholding tax, mortgage and working days calculators, numbers in words, lire to euro and invoice due dates) are now available in English too, for anyone living or working in Italy without speaking Italian.',
        toolIds: [
          'codice-fiscale',
          'generatore-codice-fiscale',
          'iban-partita-iva',
          'fattura-elettronica',
          'calcolo-iva',
          'calcolo-ritenuta-acconto',
          'calcolo-rata-mutuo',
          'calcolo-giorni-lavorativi',
          'numeri-in-lettere',
          'convertitore-lire-euro',
          'scadenze-fatture',
        ],
      },
    ],
  },
  {
    date: '2026-11-22',
    title: { it: 'Nuovi strumenti PDF e tutorial', en: 'New PDF tools and tutorial' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Rimuovi pagine vuote»: trova le pagine vuote di un PDF, anche nelle scansioni, le mostra in miniatura e scarica il file senza quelle che confermi.',
        en: 'New tool "Remove blank pages": finds the blank pages of a PDF, scans included, shows them as thumbnails and downloads the file without the ones you confirm.',
        toolIds: ['pdf-blank-pages'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: ispettore PDF, per vedere versione, misure delle pagine, font, cifratura, permessi e metadati di un file e scaricare il report in JSON.',
        en: 'New tool: PDF inspector, to see a file\'s version, page sizes, fonts, encryption, permissions and metadata and download the report as JSON.',
        toolIds: ['pdf-inspector'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: più pagine per foglio e libretto PDF, con anteprima, per stampare 2, 4, 6 o 9 pagine su un foglio o fare un libretto da piegare a metà.',
        en: 'New tool: PDF pages per sheet and booklet, with preview, to print 2, 4, 6 or 9 pages on one sheet or make a booklet to fold in half.',
        toolIds: ['pdf-nup'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: dividi le pagine doppie di un PDF in due pagine singole, con linea di taglio regolabile, ordine anche da destra a sinistra e pagine da escludere.',
        en: 'New tool: split the double pages of a PDF into two single pages, with an adjustable cut line, right-to-left order and pages to exclude.',
        toolIds: ['pdf-split-spreads'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: unisci i PDF di fronti e retri scansionati separatamente in un solo PDF con le pagine alternate, con anteprima dell\'ordine.',
        en: 'New tool: merge separately scanned fronts and backs PDFs into one PDF with alternating pages, with a preview of the order.',
        toolIds: ['pdf-interleave'],
      },
      {
        kind: 'feature',
        it: 'Nuova pagina «Tutorial» con le cose da sapere: dati che non si recuperano, ricerca Ctrl/⌘+K, preferiti e link di condivisione, «Invia a…» e catene, uso offline e casi particolari dei PDF.',
        en: 'New "Tutorial" page with things worth knowing: data that can\'t be recovered, Ctrl/⌘+K search, favorites and share links, "Send to…" and chains, offline use and special cases in the PDF tools.',
      },
    ],
  },
  {
    date: '2026-11-19',
    title: { it: 'Strumenti XML, ricerca Ctrl+K, catene e impostazioni', en: 'XML tools, Ctrl+K search, chains and settings' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Editor e visualizzatore YAML e TOML»: il file come albero con ricerca, percorso di ogni nodo, modifica di chiavi, valori e tipi, annulla e ripeti e conversione tra YAML e TOML.',
        en: 'New tool "YAML and TOML viewer and editor": the file as a tree with search, the path of each node, editing of keys, values and types, undo and redo, and conversion between YAML and TOML.',
        toolIds: ['yaml-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Confronto YAML e CSV»: le differenze tra due YAML (con percorso, liste abbinate per chiave) o tra due CSV, con le righe abbinate per le colonne chiave che scegli.',
        en: 'New tool "YAML and CSV compare": the differences between two YAML files (with path, lists matched by key) or two CSV files, with rows matched by the key columns you choose.',
        toolIds: ['yaml-csv-diff'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Convertitore JSON Schema ↔ XSD»: converte nei due sensi elementi, attributi, tipi, restrizioni e occorrenze; ciò che non ha un equivalente è elencato negli avvisi con la sua posizione.',
        en: 'New tool "JSON Schema ↔ XSD converter": converts elements, attributes, types, restrictions and occurrences both ways; anything with no equivalent is listed in the warnings with its location.',
        toolIds: ['json-schema-xsd'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Generatore di dati di prova da schema»: da un JSON Schema o da un XSD genera record che li rispettano, con seme ripetibile, numero a scelta ed esportazione in JSON, XML o CSV.',
        en: 'New tool "Test data generator from a schema": from a JSON Schema or an XSD it generates records that conform to it, with a repeatable seed, any number of records and export as JSON, XML or CSV.',
        toolIds: ['schema-test-data'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Metadati PDF»: guarda e modifica titolo, autore e date di un PDF, oppure togli tutti i metadati (anche XMP e chiavi personalizzate) prima di condividerlo.',
        en: 'New tool "PDF metadata": view and edit a PDF\'s title, author and dates, or remove all metadata (XMP and custom keys too) before sharing it.',
        toolIds: ['pdf-metadata'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Numeri di pagina e intestazioni PDF»: scrivi numero, totale, data o testo in alto e in basso su ogni pagina, con anteprima, scelta delle pagine, copertina saltata e pagine ruotate.',
        en: 'New tool "PDF page numbers, headers and footers": write the number, total, date or text at the top and bottom of every page, with preview, page selection, a skipped cover and rotated pages.',
        toolIds: ['pdf-page-text'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Comprimi PDF»: ricomprime le immagini del PDF (qualità e dimensione a scelta), ottimizza il file o trasforma le pagine in immagini, e mostra il risparmio prima del download.',
        en: 'New tool "Compress PDF": recompresses the PDF\'s images (quality and size of your choice), optimises the file or turns pages into images, and shows the saving before the download.',
        toolIds: ['pdf-compress'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Ritaglia e ridimensiona PDF»: togli i margini in millimetri con anteprima, cambia la scala delle pagine o adattale ad A4, A5, A3, Letter e Legal.',
        en: 'New tool "Crop and resize PDF": remove margins in millimetres with a preview, change the page scale or fit pages to A4, A5, A3, Letter and Legal.',
        toolIds: ['pdf-crop'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Estrai immagini da PDF»: le immagini incorporate in qualità originale (JPEG identici, le altre in PNG anche con trasparenza), con anteprima, scelta e download in ZIP.',
        en: 'New tool "Extract images from PDF": the embedded images at original quality (identical JPEGs, the others as PNG with transparency too), with preview, selection and ZIP download.',
        toolIds: ['pdf-images'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Compila e appiattisci moduli PDF»: compila testo, caselle, scelte e menu di un modulo e scarica il PDF compilato oppure appiattito, con i valori fissati nella pagina.',
        en: 'New tool "Fill in and flatten PDF forms": fill in a form\'s text, checkboxes, choices and menus and download the filled or flattened PDF, with the values fixed on the page.',
        toolIds: ['pdf-form'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Oscura aree di un PDF»: rettangoli neri disegnati sulle pagine o ricerca di un testo da coprire ovunque; le pagine oscurate diventano immagini, quindi il testo sotto non esiste più nel file.',
        en: 'New tool "Black out parts of a PDF": black rectangles drawn on the pages or a text search to cover everywhere; redacted pages become images, so the text underneath no longer exists in the file.',
        toolIds: ['pdf-redact'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Proteggi PDF con password»: password per aprire il file con cifratura AES a 256 bit e limiti facoltativi di stampa, copia e modifica, tutto nel browser.',
        en: 'New tool "Protect a PDF with a password": a password to open the file with 256-bit AES encryption and optional print, copy and edit restrictions, all in your browser.',
        toolIds: ['pdf-protect'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: editor e visualizzatore XML ad albero, con ricerca tra tag, attributi e testo, query XPath, namespace, modifica di tag, attributi e contenuto, aggiunta, spostamento ed eliminazione di nodi, annulla e ripeti.',
        en: 'New tool: tree-based XML editor and viewer, with search across tags, attributes and text, XPath queries, namespaces, editing of tags, attributes and content, adding, moving and deleting nodes, undo and redo.',
        toolIds: ['xml-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Confronto XML»: le differenze di struttura tra due documenti (elementi aggiunti e tolti, attributi e testo cambiati) con il percorso XPath, senza il rumore di rientri e ordine degli attributi.',
        en: 'New tool "XML compare": the structural differences between two documents (added and removed elements, changed attributes and text) with the XPath, without the noise of indentation and attribute order.',
        toolIds: ['xml-diff'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Da XML a tabella e CSV»: scegli l\'elemento che si ripete, appiattisci attributi e figli in colonne, guarda l\'anteprima e scarica il CSV o inviala agli altri strumenti.',
        en: 'New tool "XML to table and CSV": pick the repeating element, flatten attributes and children into columns, preview it and download the CSV or send it to the other tools.',
        toolIds: ['xml-to-csv'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Validatore XSD»: controlla un XML con uno schema XSD (tipi, faccette, ordine e numero degli elementi, attributi obbligatori, ID) e mostra ogni problema con il suo percorso XPath.',
        en: 'New tool "XSD validator": check an XML against an XSD schema (types, facets, element order and count, required attributes, IDs) and see each problem with its XPath.',
        toolIds: ['xsd-validator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «XML ↔ JSON»: converte XML in JSON e JSON in XML nei due sensi, con attributi, testo ed elementi ripetuti; prefisso, array e tipi (numeri e booleani) a scelta, errori con riga e colonna.',
        en: 'New tool "XML ↔ JSON": converts XML to JSON and JSON to XML both ways, with attributes, text and repeated elements; prefix, arrays and types (numbers and booleans) of your choice, errors with line and column.',
        toolIds: ['xml-json-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Visualizzatore HTML e DOM»: la pagina come albero DOM, query con selettori CSS e XPath, percorso XPath e CSS di ogni nodo; nessuno script viene eseguito.',
        en: 'New tool "HTML and DOM viewer": the page as a DOM tree, queries with CSS selectors and XPath, XPath and CSS path of each node; no script is run.',
        toolIds: ['html-dom-viewer'],
      },
      {
        kind: 'improvement',
        it: 'Il menu «Invia a…» ha un campo per filtrare gli strumenti quando l\'elenco è lungo: scrivi una parte del nome e premi Invio per inviare al primo risultato.',
        en: 'The "Send to…" menu has a field to filter tools when the list is long: type part of the name and press Enter to send to the first result.',
      },
      {
        kind: 'improvement',
        it: 'Ricerca rapida con Ctrl+K (⌘+K su Mac) da qualunque pagina: scrivi il nome di uno strumento, scegli con le frecce e premi Invio. C\'è anche il pulsante con la lente nell\'intestazione.',
        en: 'Quick search with Ctrl+K (⌘+K on Mac) from any page: type a tool name, pick with the arrow keys and press Enter. There is also a magnifier button in the header.',
      },
      {
        kind: 'improvement',
        it: 'Catene di strumenti: collega più strumenti in un percorso (ad esempio JSON Formatter → JSON Viewer), salvalo e, dopo ogni passo, «Invia a…» propone per primo il successivo. Nelle catene salvate restano solo nome e strumenti, mai i dati.',
        en: 'Tool chains: link several tools in a path (for example JSON Formatter → JSON Viewer), save it and, after each step, "Send to…" offers the next one first. Saved chains keep only a name and the tools, never your data.',
      },
      {
        kind: 'improvement',
        it: 'Esporta e importa tutte le impostazioni (tema, preferiti e menu, catene) in un solo file JSON dalla pagina Privacy, per portarle su un altro dispositivo.',
        en: 'Export and import all your settings (theme, favorites and menus, chains) in a single JSON file from the Privacy page, to move them to another device.',
      },
    ],
  },
  {
    date: '2026-11-18',
    title: { it: 'Codice fiscale, confronto testi e stampa', en: 'Tax code, text comparison and printing' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: costruttore di link UTM per campagne, con canali predefiniti, avvisi su maiuscole e spazi, più sorgenti insieme e download in .csv.',
        en: 'New tool: UTM link builder for campaigns, with channel presets, warnings about case and spaces, several sources at once and .csv download.',
        toolIds: ['utm-link-builder'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: costo del viaggio e consumo carburante, con conversione tra l/100 km, km/l e mpg, stima della CO2 e calcolo dei chilometri con un budget.',
        en: 'New tool: trip cost and fuel consumption, with conversion between l/100 km, km/l and mpg, a CO2 estimate and a range calculation for a budget.',
        toolIds: ['trip-cost-calculator'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Elenco ↔ riga»: trasforma un elenco in una sola riga con separatori e apici (preset per SQL, JSON, JavaScript, CSV, URL e riga di comando, con gli escape giusti) e una riga in un elenco, rispettando le voci tra apici.',
        en: 'New tool "List ↔ line": turn a list into a single line with separators and quotes (presets for SQL, JSON, JavaScript, CSV, URL and command line, with the right escaping) and a line back into a list, respecting quoted items.',
        toolIds: ['list-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Estrai dal testo»: incolla un testo e ottieni l\'elenco di email, link, IP, date, telefoni, IBAN, hashtag e altro, con conteggio per tipo, doppioni tolti, ordine a scelta, copia e download in .txt o .csv.',
        en: 'New tool "Text extractor": paste a text and get the list of emails, links, IPs, dates, phone numbers, IBANs, hashtags and more, with a count per kind, duplicates removed, your choice of order, copy and download as .txt or .csv.',
        toolIds: ['text-extractor'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: converte testo in byte (esadecimale, binario, decimale, ottale, Base64) e viceversa, con più codifiche, tabella dei caratteri e anteprima hex dump di un file.',
        en: 'New tool: converts text to bytes (hex, binary, decimal, octal, Base64) and back, with several encodings, a character table and a hex dump preview of a file.',
        toolIds: ['text-binary-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: escape e unescape di stringhe per JSON, JavaScript, Python, regex, shell, SQL, CSV, Java e PHP, con errori precisi e supporto alle emoji.',
        en: 'New tool: string escape and unescape for JSON, JavaScript, Python, regex, shell, SQL, CSV, Java and PHP, with precise errors and emoji support.',
        toolIds: ['string-escape'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: crea archivi ZIP da file e cartelle, oppure apri uno ZIP, cerca nell\'elenco e scarica solo ciò che serve, con controlli contro archivi pericolosi.',
        en: 'New tool: create ZIP archives from files and folders, or open a ZIP, search the list and download only what you need, with checks against dangerous archives.',
        toolIds: ['zip-tool'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: oscura parti di un\'immagine con riquadro pieno, pixelatura o sfocatura, con annulla e ripristina e senza metadati nel file.',
        en: 'New tool: redact parts of an image with a solid box, pixelation or blur, with undo and redo and no metadata in the output file.',
        toolIds: ['image-redact'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: dividi il conto alla romana o per consumo, con mancia, costi comuni e arrotondamento della quota.',
        en: 'New tool: split the bill equally or by consumption, with tip, shared costs and share rounding.',
        toolIds: ['split-bill'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento: conto alla rovescia a una data, con giorni lavorativi, fusi orari, feste e file calendario .ics.',
        en: 'New tool: countdown to a date, with working days, time zones, holidays and an .ics calendar file.',
        toolIds: ['countdown'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Confronta elenchi»: incolla due elenchi e vedi unione, voci in comune, solo in A, solo in B e doppioni, con conteggi, copia e download di ogni scheda.',
        en: 'New tool "List compare": paste two lists and see the union, items in common, only in A, only in B and duplicates, with counts, copy and download for each tab.',
        toolIds: ['list-compare'],
      },
      {
        kind: 'new-tool',
        it: 'Nuovo strumento «Pulisci testo»: incolla un testo da PDF, email o Word e ottieni la versione pulita, con righe riunite, spazi doppi tolti, virgolette semplici, caratteri invisibili e tag HTML rimossi.',
        en: 'New tool "Text cleaner": paste text from a PDF, email or Word and get a clean version, with lines joined, double spaces removed, straight quotes, and invisible characters and HTML tags stripped.',
        toolIds: ['text-cleaner'],
      },
      {
        kind: 'improvement',
        it: 'In fondo a ogni strumento trovi i collegamenti agli strumenti affini, per passare da uno all\'altro senza tornare alla home.',
        en: 'At the bottom of every tool you now find links to related tools, to move from one to another without going back to the home page.',
      },
      {
        kind: 'new-tool',
        it: 'Timer con conto alla rovescia, cronometro con giri e pomodoro; calcolatrice scientifica con cronologia; generatore di numeri casuali, dadi, estrazioni da un elenco e squadre.',
        en: 'Timer with countdown, stopwatch with laps and Pomodoro; scientific calculator with history; generator of random numbers, dice, draws from a list and teams.',
        toolIds: ['timer', 'scientific-calculator', 'random-number-generator'],
      },
      {
        kind: 'new-tool',
        it: 'Estrazione del testo dai PDF, anche protetti da password: righe, paragrafi e colonne ricostruiti, scarico in TXT o Markdown.',
        en: 'Text extraction from PDFs, password-protected ones too: lines, paragraphs and columns rebuilt, download as TXT or Markdown.',
        toolIds: ['pdf-to-text'],
      },
      {
        kind: 'new-tool',
        it: 'Generatore di codice fiscale e di partita IVA con dati di prova, utile per testare moduli e gestionali.',
        en: 'Generator of Italian tax codes and VAT numbers with test data, handy for testing forms and software.',
        toolIds: ['generatore-codice-fiscale'],
      },
      {
        kind: 'new-tool',
        it: 'Calcolo di sottoreti IP, conversione da docker run a Docker Compose, generatore di CSS clamp(), calcolatrice di orari e scadenze delle fatture.',
        en: 'IP subnet calculator, docker run to Docker Compose converter, CSS clamp() generator, time calculator and invoice due dates.',
        toolIds: ['subnet-calculator', 'docker-run-to-compose', 'css-clamp-calculator', 'time-calculator', 'scadenze-fatture'],
      },
      {
        kind: 'new-tool',
        it: 'Confronto JSON strutturale: differenze per percorso con valore vecchio e nuovo, array per indice, come insiemi o per chiave, albero unito ed esportazione come JSON Patch.',
        en: 'Structural JSON diff: differences by path with old and new value, arrays by index, as sets or by key, merged tree view and JSON Patch export.',
        toolIds: ['json-diff'],
      },
      {
        kind: 'feature',
        it: 'Scorciatoie da tastiera in tutti gli strumenti: premi ? per vedere l\'elenco.',
        en: 'Keyboard shortcuts in every tool: press ? to see the list.',
      },
      {
        kind: 'feature',
        it: 'Nella home puoi incollare un testo o trascinare un file: il sito propone gli strumenti adatti.',
        en: 'On the home page you can paste some text or drop a file, and the site suggests the right tools.',
      },
      {
        kind: 'feature',
        it: 'Dalla versione installata come app puoi condividere testi e file verso rrstudio tools e aprirli con gli strumenti giusti.',
        en: 'With the installed app you can share text and files to rrstudio tools and open them with the right tools.',
      },
      {
        kind: 'feature',
        it: 'Stampa dei risultati negli strumenti di calcolo, con un impaginato pulito.',
        en: 'Print the results of the calculation tools, with a clean layout.',
      },
      {
        kind: 'feature',
        it: 'Da ogni strumento puoi segnalare un problema o suggerire un miglioramento: si apre un modulo GitHub già compilato.',
        en: 'From every tool you can report a problem or suggest an improvement: a pre-filled GitHub form opens.',
      },
      {
        kind: 'feature',
        it: 'Questa pagina Novità, con un feed per seguire gli aggiornamenti, e il badge «Nuovo» sugli strumenti appena arrivati.',
        en: 'This What\'s new page, with a feed to follow updates, and a "New" badge on newly added tools.',
      },
      {
        kind: 'improvement',
        it: 'Confronto testi più comodo: i risultati scorrono in una propria area, la barra dei comandi resta sempre in vista, puoi nascondere i testi, andare a capo e saltare a una riga, e spostarti tra le differenze con F7.',
        en: 'Easier text comparison: results scroll in their own area, the toolbar stays in view, you can hide the texts, wrap lines and jump to a line, and move between differences with F7.',
        toolIds: ['text-diff'],
      },
    ],
  },
  {
    date: '2026-11-17',
    title: { it: 'App installabile, preferiti e molti nuovi strumenti', en: 'Installable app, favorites and many new tools' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Filigrana per immagini e PDF, selettore di colori e palette da un\'immagine, da SVG a PNG, convertitore di formato per le immagini.',
        en: 'Watermark for images and PDFs, color picker and palette from an image, SVG to PNG, image format converter.',
        toolIds: ['image-watermark', 'image-color-picker', 'svg-to-png', 'image-converter'],
      },
      {
        kind: 'new-tool',
        it: 'Generatori HMAC, chiavi SSH e CSR, condivisione di un segreto con Shamir.',
        en: 'HMAC, SSH key and CSR generators, secret sharing with Shamir.',
        toolIds: ['hmac-generator', 'ssh-key-generator', 'csr-generator', 'shamir-secret-sharing'],
      },
      {
        kind: 'new-tool',
        it: 'Convertitori di colori e cURL, analisi degli URL, interesse composto.',
        en: 'Color and cURL converters, URL parser, compound interest.',
        toolIds: ['color-converter', 'curl-converter', 'url-parser', 'compound-interest'],
      },
      {
        kind: 'new-tool',
        it: 'Statistica, proporzioni, ispettore Unicode, numeri romani, codice Morse, cifrari classici, lire in euro.',
        en: 'Statistics, aspect ratio, Unicode inspector, Roman numerals, Morse code, classic ciphers, lire to euro.',
        toolIds: ['statistics-calculator', 'aspect-ratio-calculator', 'unicode-inspector', 'roman-numerals', 'morse-code', 'classic-ciphers', 'convertitore-lire-euro'],
      },
      {
        kind: 'new-tool',
        it: 'Dati finti, interrogazioni JSONPath, firma dei PDF, ritaglio e rotazione immagini, anteprima dei meta tag.',
        en: 'Fake data, JSONPath queries, PDF signing, image crop and rotate, meta tag preview.',
        toolIds: ['fake-data-generator', 'json-query', 'pdf-sign', 'image-crop', 'meta-tag-preview'],
      },
      {
        kind: 'new-tool',
        it: 'Trentuno strumenti in una volta: ritenuta d\'acconto, rata del mutuo, numeri in lettere, formattatori YAML, XML e SQL, TOTP, cifratura dei file, lettore di QR code e molti altri.',
        en: 'Thirty-one tools at once: Italian withholding tax, mortgage payments, numbers in words, YAML, XML and SQL formatters, TOTP, file encryption, QR code reader and many more.',
        toolIds: ['calcolo-ritenuta-acconto', 'calcolo-rata-mutuo', 'numeri-in-lettere', 'totp-generator', 'file-encrypt', 'qr-code-reader'],
      },
      {
        kind: 'feature',
        it: 'Il sito si può installare come app e funziona anche senza connessione.',
        en: 'The site can be installed as an app and also works offline.',
      },
      {
        kind: 'feature',
        it: 'Preferiti e menu personalizzati, con esportazione e importazione in un file e link per passarli a un altro dispositivo. Restano nel tuo browser.',
        en: 'Favorites and custom menus, with export and import to a file and a link to move them to another device. They stay in your browser.',
      },
      {
        kind: 'feature',
        it: 'Link condivisibili in 36 strumenti: l\'impostazione che hai scelto si rimette uguale a chi apre il link. Nel link non finiscono mai i tuoi file.',
        en: 'Shareable links in 36 tools: the settings you chose are restored for whoever opens the link. Your files never end up in the link.',
      },
      {
        kind: 'feature',
        it: 'Funzione «Invia a…»: passi il risultato di uno strumento a un altro senza copiare e incollare.',
        en: '"Send to…": pass the result of one tool to another without copy and paste.',
      },
      {
        kind: 'improvement',
        it: 'Guide «come si fa» e domande frequenti negli strumenti, home con 8 categorie, filtro Preferiti e schede più compatte su telefono.',
        en: '"How to" guides and FAQs in the tools, a home page with 8 categories, a Favorites filter and more compact cards on phones.',
      },
      {
        kind: 'improvement',
        it: 'Pagine più veloci a comparire e più reattive.',
        en: 'Pages appear faster and respond more quickly.',
      },
    ],
  },
  {
    date: '2026-11-16',
    title: { it: 'Versione inglese e nuovi strumenti', en: 'English version and new tools' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Codice QR, calcolo dell\'IVA, confronto testi, convertitore CSV/JSON/Excel, JWT, UUID, timestamp, contrasto dei colori, editor Markdown, contaparole, prova delle espressioni regolari, giorni lavorativi.',
        en: 'QR code, VAT calculator, text diff, CSV/JSON/Excel converter, JWT, UUID, timestamp, color contrast, Markdown editor, word counter, regex tester, working days.',
        toolIds: ['qr-code-generator', 'calcolo-iva', 'text-diff', 'csv-json-converter', 'jwt-decoder', 'uuid-generator', 'timestamp-converter', 'color-contrast-checker', 'markdown-editor', 'word-counter', 'regex-tester', 'calcolo-giorni-lavorativi'],
      },
      {
        kind: 'new-tool',
        it: 'Visualizzatore di fatture elettroniche, da immagini a PDF e da PDF a immagini, lettore dei dati EXIF.',
        en: 'E-invoice viewer, images to PDF and PDF to images, EXIF viewer.',
        toolIds: ['fattura-elettronica', 'images-to-pdf', 'pdf-to-images', 'exif-viewer'],
      },
      {
        kind: 'new-tool',
        it: 'Visualizzatore e editor JSON.',
        en: 'JSON viewer and editor.',
        toolIds: ['json-viewer'],
      },
      {
        kind: 'improvement',
        it: 'Il calcolo del codice fiscale ora gestisce anche i comuni soppressi e gli stati esteri.',
        en: 'The tax code tool now also handles suppressed municipalities and foreign states.',
        toolIds: ['codice-fiscale'],
      },
      {
        kind: 'new-tool',
        it: 'Verifica del codice fiscale e di IBAN e partita IVA.',
        en: 'Validation of Italian tax codes, IBANs and VAT numbers.',
        toolIds: ['codice-fiscale', 'iban-partita-iva'],
      },
      {
        kind: 'feature',
        it: 'Il sito è disponibile in inglese: aggiungi /en/ all\'indirizzo oppure usa il selettore di lingua.',
        en: 'The site is available in English: add /en/ to the address or use the language switch.',
      },
      {
        kind: 'feature',
        it: 'Strumenti divisi per categoria nella home e informativa sulla privacy.',
        en: 'Tools grouped by category on the home page, and a privacy notice.',
      },
      {
        kind: 'improvement',
        it: 'Più accessibilità, anteprime più curate quando si condivide un indirizzo del sito.',
        en: 'Better accessibility and nicer previews when a page of the site is shared.',
      },
    ],
  },
  {
    date: '2026-11-15',
    title: { it: 'Prima uscita', en: 'First release' },
    entries: [
      {
        kind: 'new-tool',
        it: 'Dalla prima uscita: CSV in dashboard, generatore di password, calcolo di hash, strumenti per i PDF (unisci, dividi, ruota, riordina), compressione immagini, Base64, codifica degli URL e formattatore JSON.',
        en: 'From day one: CSV to dashboard, password generator, hash calculator, PDF tools (merge, split, rotate, reorder), image compressor, Base64, URL encoding and JSON formatter.',
        toolIds: ['csv-dashboard', 'password-generator', 'hash-generator', 'pdf-tools', 'image-compressor', 'base64', 'url-encode', 'json-formatter'],
      },
      {
        kind: 'fix',
        it: 'Esportazione in PNG e PDF: margini corretti e file PDF molto più piccoli.',
        en: 'PNG and PDF export: correct margins and much smaller PDF files.',
        toolIds: ['csv-dashboard'],
      },
    ],
  },
];
