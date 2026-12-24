// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const SAMPLE_IT = `# Guida rapida al Markdown

Scrivi a sinistra, leggi a destra. Puoi usare il **grassetto**, il *corsivo*, il ~~barrato~~ e il \`codice in linea\`.
Per andare a capo senza aprire un nuovo paragrafo, finisci la riga con due spazi.  
Questa riga è la successiva.

## Elenchi

- Prima voce
- Seconda voce
  - una voce annidata
  - un'altra
    1. con un elenco numerato
    2. dentro l'elenco annidato

1. Primo passo
2. Secondo passo

### Attività

- [x] Scrivere la bozza
- [ ] Rileggere il testo
- [ ] Esportare in HTML o PDF

## Citazioni e codice

> Un buon testo si legge due volte:
> la prima per capirlo, la seconda per migliorarlo.

\`\`\`js
function saluta(nome) {
  return \`Ciao, \${nome}!\`;
}
\`\`\`

## Tabella

| Frutto  | Colore | Prezzo (€/kg) |
| :------ | :----: | ------------: |
| Mela    | rosso  |          2,40 |
| Banana  | giallo |          1,90 |
| Mirtillo | blu   |         12,00 |

---

Un [link di esempio](https://example.com "Sito di esempio") e un'immagine esterna, che qui non viene caricata da sola:

![Logo di esempio](https://example.com/logo.png)
`;

const SAMPLE_EN = `# Markdown quick guide

Write on the left, read on the right. You can use **bold**, *italic*, ~~strikethrough~~ and \`inline code\`.
To start a new line without a new paragraph, end the line with two spaces.  
This line is the next one.

## Lists

- First item
- Second item
  - a nested item
  - another one
    1. with a numbered list
    2. inside the nested list

1. First step
2. Second step

### Tasks

- [x] Write the draft
- [ ] Proofread the text
- [ ] Export to HTML or PDF

## Quotes and code

> A good text is read twice:
> the first time to understand it, the second to improve it.

\`\`\`js
function greet(name) {
  return \`Hello, \${name}!\`;
}
\`\`\`

## Table

| Fruit     | Colour | Price (€/kg) |
| :-------- | :----: | -----------: |
| Apple     | red    |         2.40 |
| Banana    | yellow |         1.90 |
| Blueberry | blue   |        12.00 |

---

An [example link](https://example.com "Example site") and an external image, which is not loaded by itself here:

![Example logo](https://example.com/logo.png)
`;

const it = {
  'md.lead':
    'Scrivi in Markdown e guarda subito il risultato accanto. Titoli, elenchi (anche di attività), tabelle, citazioni e codice: poi esporta in .md, in HTML o in PDF. Niente viene caricato né inviato: la bozza resta nel tuo browser.',
  'md.toolbar': 'Formattazione',
  'md.bold': 'Grassetto',
  'md.italic': 'Corsivo',
  'md.link': 'Link',
  'md.heading': 'Titolo',
  'md.list': 'Elenco',
  'md.code': 'Codice',
  'md.input': 'Markdown',
  'md.input.ph': 'Scrivi qui in Markdown…',
  'md.preview': 'Anteprima',
  'md.preview.empty': 'L’anteprima appare qui mentre scrivi.',
  'md.open': 'Apri file',
  'md.open.err': 'Impossibile leggere il file come testo (massimo 5 MB).',
  'md.sample': 'Carica un esempio',
  'md.export': 'Esporta',
  'md.export.md': 'Scarica .md',
  'md.export.html': 'Scarica HTML',
  'md.export.pdf': 'PDF (stampa)',
  'md.export.hint': 'Il PDF si ottiene dalla finestra di stampa del browser: scegli «Salva come PDF». Si stampa solo l’anteprima; le immagini esterne non vengono caricate.',
  'md.stats': '{words} {words|parola|parole} · {chars} {chars|carattere|caratteri} · lettura {reading}',
  'md.stats.empty': '0 parole',
  'md.draft.saved': 'Bozza salvata in questo browser',
  'md.draft.none': 'Nessuna bozza salvata',
  'md.draft.clear': 'Cancella bozza',
  'md.draft.note': 'La bozza si salva solo nel tuo browser (localStorage) e non viene mai inviata. «Cancella bozza» la elimina da qui.',
  'md.draft.off': 'Il browser non permette di salvare la bozza: il testo resta solo finché la pagina è aperta.',
  'md.safe':
    'Anteprima sicura: l’HTML scritto nel testo non viene eseguito, sono ammessi solo link http, https e mailto, e le immagini esterne non si caricano da sole.',
  'md.img.ext': 'immagine esterna: {url}',
  'md.img.off': 'immagine: {alt}',
  'md.title.fallback': 'documento',
  'md.link.ph': 'https://',
  'md.text.ph': 'testo',
  'md.sample.text': SAMPLE_IT,
  'guide.markdown-editor.step.1': 'Scrivi in Markdown a sinistra, o apri un file .md: l\'anteprima si aggiorna mentre scrivi.',
  'guide.markdown-editor.step.2': 'Usa la barra per titoli, elenchi, tabelle, citazioni e codice, se non ricordi la sintassi.',
  'guide.markdown-editor.step.3': 'Esporta in .md o in HTML, oppure stampa e scegli «Salva come PDF».',
  'guide.markdown-editor.q.1': 'Come si fa una tabella?',
  'guide.markdown-editor.a.1': 'Separa le colonne con il carattere | e metti sotto l\'intestazione una riga di trattini, per esempio | --- | --- |. Il pulsante della tabella inserisce uno schema già pronto da riempire.',
  'guide.markdown-editor.q.2': 'La bozza viene salvata?',
  'guide.markdown-editor.a.2': 'Sì, ma solo in questo browser e su questo dispositivo: non arriva a nessun server. «Cancella bozza» la elimina. In una finestra anonima, o se cancelli i dati del sito, si perde: esporta il file se ci tieni.',
  'guide.markdown-editor.q.3': 'Perché le immagini esterne non si vedono?',
  'guide.markdown-editor.a.3': 'Per non fare richieste ad altri siti mentre scrivi: al loro posto compare l\'indirizzo. Nel file esportato il collegamento all\'immagine resta com\'è e funziona dove il Markdown verrà pubblicato.',
  'guide.markdown-editor.q.4': 'Posso scrivere HTML dentro il testo?',
  'guide.markdown-editor.a.4': 'L\'anteprima non esegue l\'HTML per sicurezza, quindi script e contenuti incorporati non funzionano. Molti siti che accettano Markdown fanno lo stesso: conviene restare sulla sintassi normale.',
  'guide.markdown-editor.privacy': 'Il testo resta nel tuo browser: la bozza è salvata solo sul tuo dispositivo e non viene mai inviata.',
} as const;

const en: Record<keyof typeof it, string> = {
  'md.lead':
    'Write Markdown and see the result next to it. Headings, lists (task lists too), tables, quotes and code: then export as .md, HTML or PDF. Nothing is uploaded or sent: the draft stays in your browser.',
  'md.toolbar': 'Formatting',
  'md.bold': 'Bold',
  'md.italic': 'Italic',
  'md.link': 'Link',
  'md.heading': 'Heading',
  'md.list': 'List',
  'md.code': 'Code',
  'md.input': 'Markdown',
  'md.input.ph': 'Write Markdown here…',
  'md.preview': 'Preview',
  'md.preview.empty': 'The preview appears here as you write.',
  'md.open': 'Open file',
  'md.open.err': 'Could not read the file as text (5 MB at most).',
  'md.sample': 'Load an example',
  'md.export': 'Export',
  'md.export.md': 'Download .md',
  'md.export.html': 'Download HTML',
  'md.export.pdf': 'PDF (print)',
  'md.export.hint': 'The PDF comes from the browser print dialog: choose “Save as PDF”. Only the preview is printed; external images are not loaded.',
  'md.stats': '{words} {words|word|words} · {chars} {chars|character|characters} · reading {reading}',
  'md.stats.empty': '0 words',
  'md.draft.saved': 'Draft saved in this browser',
  'md.draft.none': 'No draft saved',
  'md.draft.clear': 'Clear draft',
  'md.draft.note': 'The draft is saved only in your browser (localStorage) and never sent anywhere. “Clear draft” removes it from here.',
  'md.draft.off': 'The browser does not allow saving the draft: the text lasts only while the page is open.',
  'md.safe':
    'Safe preview: HTML written in the text is not run, only http, https and mailto links are allowed, and external images do not load by themselves.',
  'md.img.ext': 'external image: {url}',
  'md.img.off': 'image: {alt}',
  'md.title.fallback': 'document',
  'md.link.ph': 'https://',
  'md.text.ph': 'text',
  'md.sample.text': SAMPLE_EN,
  'guide.markdown-editor.step.1': 'Write Markdown on the left, or open an .md file: the preview updates as you type.',
  'guide.markdown-editor.step.2': 'Use the toolbar for headings, lists, tables, quotes and code if you do not remember the syntax.',
  'guide.markdown-editor.step.3': 'Export to .md or HTML, or print and choose "Save as PDF".',
  'guide.markdown-editor.q.1': 'How do I make a table?',
  'guide.markdown-editor.a.1': 'Separate the columns with the | character and put a row of dashes under the header, for example | --- | --- |. The table button inserts a ready-made layout to fill in.',
  'guide.markdown-editor.q.2': 'Is my draft saved?',
  'guide.markdown-editor.a.2': 'Yes, but only in this browser and on this device: it never reaches a server. You can delete it with the button for clearing the draft. In a private window, or if you clear site data, it is lost: export the file if it matters.',
  'guide.markdown-editor.q.3': 'Why are external images not shown?',
  'guide.markdown-editor.a.3': 'So that no requests go to other sites while you write: the address appears in their place. In the exported file the image link is kept and works wherever the Markdown is published.',
  'guide.markdown-editor.q.4': 'Can I write HTML inside the text?',
  'guide.markdown-editor.a.4': 'The preview does not run HTML, for safety, so scripts and embeds do not work. Many sites that accept Markdown do the same, so it is best to stick to the standard syntax.',
  'guide.markdown-editor.privacy': 'The text stays in your browser: the draft is saved only on your device and is never sent.',
};

export const MD_DICTIONARIES: ToolDictionaries = { it, en };
