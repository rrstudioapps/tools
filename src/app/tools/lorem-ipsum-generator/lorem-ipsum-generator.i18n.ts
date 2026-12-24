// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const it = {
  'lorem.lead':
    'Genera testo segnaposto Lorem ipsum in paragrafi, frasi o parole, in testo semplice o in HTML con i tag <p>. Con un seme scelto da te il testo è sempre lo stesso, utile per mockup e test ripetibili.',
  'lorem.unit': 'Unità',
  'lorem.unit.paragraphs': 'Paragrafi',
  'lorem.unit.sentences': 'Frasi',
  'lorem.unit.words': 'Parole',
  'lorem.count': 'Quantità',
  'lorem.count.range': 'da {min} a {max}',
  'lorem.classic': 'Comincia con «Lorem ipsum dolor sit amet…»',
  'lorem.format': 'Formato',
  'lorem.format.text': 'Testo',
  'lorem.format.html': 'HTML <p>',
  'lorem.seed': 'Seme (facoltativo)',
  'lorem.seed.ph': 'vuoto = casuale',
  'lorem.seed.hint': 'Con lo stesso seme e le stesse opzioni ottieni sempre lo stesso testo.',
  'lorem.seed.used': 'Seme usato: {seed}',
  'lorem.seed.fixed': 'Seme fisso: «Genera» non cambia il testo.',
  'lorem.generate': 'Genera',
  'lorem.download': 'Scarica',
  'lorem.out': 'Testo generato',
  'lorem.meta': '{words} {words|parola|parole} · {chars} {chars|carattere|caratteri}',
  'lorem.shortcut': 'Scorciatoia: Ctrl + Invio (⌘ + Invio su Mac).',
  'lorem.info.what.title': 'Che testo è',
  'lorem.info.what.desc':
    'Le parole vengono dal testo latino di Cicerone (De finibus bonorum et malorum) da cui nasce il Lorem ipsum. Le frasi hanno da 5 a 15 parole, i paragrafi da 4 a 8 frasi.',
  'lorem.info.seed.title': 'Il seme',
  'lorem.info.seed.desc':
    'Il generatore è deterministico (mulberry32): lo stesso seme dà lo stesso testo su qualsiasi browser. Senza seme se ne sceglie uno casuale con la crittografia del browser e lo vedi qui sotto, così puoi rifarlo.',
  'lorem.info.priv.title': 'Dove vanno i dati',
  'lorem.info.priv.desc':
    'Tutto avviene in questa pagina: nulla viene salvato, messo nell\'indirizzo o inviato. Il testo sparisce quando ricarichi.',
  'guide.lorem-ipsum-generator.step.1': 'Scegli se vuoi paragrafi, frasi o parole, e quanti.',
  'guide.lorem-ipsum-generator.step.2': 'Decidi se iniziare con «Lorem ipsum dolor sit amet» e se avere i tag <p>.',
  'guide.lorem-ipsum-generator.step.3': 'Genera e copia; scrivi un seme se vuoi ritrovare lo stesso testo.',
  'guide.lorem-ipsum-generator.q.1': 'Che cosa significa Lorem ipsum?',
  'guide.lorem-ipsum-generator.a.1': 'Niente di preciso: sono parole latine rimescolate da un\'opera di Cicerone del 45 a.C. Si usa perché ha un aspetto simile a un testo vero senza distrarre chi guarda l\'impaginazione.',
  'guide.lorem-ipsum-generator.q.2': 'Quando è meglio non usarlo?',
  'guide.lorem-ipsum-generator.a.2': 'Quando il contenuto decide il disegno: pulsanti, titoli, moduli e messaggi di errore vanno provati con testi veri, perché lunghezza e tono cambiano tutto.',
  'guide.lorem-ipsum-generator.q.3': 'A cosa serve il seme?',
  'guide.lorem-ipsum-generator.a.3': 'A riottenere esattamente lo stesso testo, per esempio per confrontare due versioni di una pagina o per una prova automatica che deve dare sempre lo stesso risultato.',
  'guide.lorem-ipsum-generator.q.4': 'Come evito di pubblicarlo per sbaglio?',
  'guide.lorem-ipsum-generator.a.4': 'Prima di andare online cerca «lorem» e «ipsum» in tutto il sito, comprese le descrizioni per i motori di ricerca e i testi alternativi delle immagini.',
  'guide.lorem-ipsum-generator.privacy': 'Il testo viene generato nel tuo browser, senza richieste di rete.',
};

const en: typeof it = {
  'lorem.lead':
    'Generate Lorem ipsum placeholder text as paragraphs, sentences or words, as plain text or as HTML with <p> tags. With a seed of your choice the text is always the same, handy for mockups and repeatable tests.',
  'lorem.unit': 'Unit',
  'lorem.unit.paragraphs': 'Paragraphs',
  'lorem.unit.sentences': 'Sentences',
  'lorem.unit.words': 'Words',
  'lorem.count': 'Amount',
  'lorem.count.range': '{min} to {max}',
  'lorem.classic': 'Start with "Lorem ipsum dolor sit amet…"',
  'lorem.format': 'Format',
  'lorem.format.text': 'Text',
  'lorem.format.html': 'HTML <p>',
  'lorem.seed': 'Seed (optional)',
  'lorem.seed.ph': 'empty = random',
  'lorem.seed.hint': 'With the same seed and the same options you always get the same text.',
  'lorem.seed.used': 'Seed used: {seed}',
  'lorem.seed.fixed': 'Fixed seed: "Generate" does not change the text.',
  'lorem.generate': 'Generate',
  'lorem.download': 'Download',
  'lorem.out': 'Generated text',
  'lorem.meta': '{words} {words|word|words} · {chars} {chars|character|characters}',
  'lorem.shortcut': 'Shortcut: Ctrl + Enter (⌘ + Enter on Mac).',
  'lorem.info.what.title': 'What text it is',
  'lorem.info.what.desc':
    'The words come from Cicero\'s Latin text (De finibus bonorum et malorum) that Lorem ipsum derives from. Sentences have 5 to 15 words, paragraphs 4 to 8 sentences.',
  'lorem.info.seed.title': 'The seed',
  'lorem.info.seed.desc':
    'The generator is deterministic (mulberry32): the same seed gives the same text in any browser. Without a seed a random one is chosen with the browser\'s cryptography and shown below, so you can reproduce it.',
  'lorem.info.priv.title': 'Where your data goes',
  'lorem.info.priv.desc':
    'Everything happens on this page: nothing is stored, put in the address or sent. The text disappears when you reload.',
  'guide.lorem-ipsum-generator.step.1': 'Choose paragraphs, sentences or words, and how many.',
  'guide.lorem-ipsum-generator.step.2': 'Decide whether to start with "Lorem ipsum dolor sit amet" and whether to include <p> tags.',
  'guide.lorem-ipsum-generator.step.3': 'Generate and copy; enter a seed if you want to get the same text again.',
  'guide.lorem-ipsum-generator.q.1': 'What does Lorem ipsum mean?',
  'guide.lorem-ipsum-generator.a.1': 'Nothing precise: it is scrambled Latin from a work by Cicero of 45 BC. It is used because it looks like real text without distracting whoever is judging the layout.',
  'guide.lorem-ipsum-generator.q.2': 'When is it better not to use it?',
  'guide.lorem-ipsum-generator.a.2': 'When the content drives the design: buttons, headings, forms and error messages should be tried with real text, because length and tone change everything.',
  'guide.lorem-ipsum-generator.q.3': 'What is the seed for?',
  'guide.lorem-ipsum-generator.a.3': 'To get exactly the same text again, for example to compare two versions of a page or for an automated test that must always give the same result.',
  'guide.lorem-ipsum-generator.q.4': 'How do I avoid publishing it by mistake?',
  'guide.lorem-ipsum-generator.a.4': 'Before going live search the whole site for "lorem" and "ipsum", including search descriptions and image alternative texts.',
  'guide.lorem-ipsum-generator.privacy': 'The text is generated in your browser, with no network requests.',
};

export const LOREM_DICTIONARIES: ToolDictionaries = { it, en };
