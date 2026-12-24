// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const it = {
  'colc.lead':
    'Scrivi un colore in qualunque notazione CSS o sceglilo con il selettore e vedilo in HEX, RGB, HSL, HWB, OKLCH, OKLAB e CMYK. Genera la scala di tinte 50-950 e le armonie, da copiare o esportare come variabili CSS e JSON.',
  'colc.input': 'Colore',
  'colc.picker': 'Selettore di colore',
  'colc.hint': 'HEX (3, 4, 6 o 8 cifre), rgb(), hsl(), hwb(), oklch(), oklab() o un nome CSS come rebeccapurple.',
  'colc.err': 'Colore non riconosciuto: prova con #3b82f6, rgb(59 130 246), hsl(217 91% 60%), oklch(62% 0.19 260) o un nome CSS.',
  'colc.gamut':
    'Questo colore è fuori dal gamut sRGB: è stato riportato dentro riducendo la croma, mantenendo luminosità e tinta. Valore usato: oklch({value}).',
  'colc.reps': 'Rappresentazioni',
  'colc.copy': 'Copia {what}',
  'colc.cmyk.note': 'Il CMYK è solo indicativo: è una formula semplice, senza profilo colore di stampa, e non coincide con quello di una tipografia.',
  'colc.contrast': 'Verifica il contrasto con questo colore',
  'colc.shades': 'Scala di tinte e ombre',
  'colc.shades.hint':
    'Da 50 (chiarissimo) a 950 (quasi nero), con stessa tinta in OKLCH. Il gradino evidenziato è il tuo colore. Premi un campione per copiarne l\'HEX.',
  'colc.harmonies': 'Colori abbinati',
  'colc.h.complementary': 'Complementare',
  'colc.h.analogous': 'Analoghi',
  'colc.h.triadic': 'Triadici',
  'colc.swatch.copy': '{name} {hex}: copia',
  'colc.copied': 'Copiato {hex}',
  'colc.export': 'Esporta la scala',
  'colc.export.as': 'Formato di esportazione',
  'colc.export.css': 'Variabili CSS',
  'colc.export.json': 'JSON',
  'colc.name': 'Nome',
  'colc.export.copy': 'Copia',
  'colc.info.oklch.title': 'Perché OKLCH',
  'colc.info.oklch.desc':
    'In OKLCH la luminosità percepita è uniforme: cambiando solo la L si ottengono tinte e ombre equilibrate, cosa che con HSL non succede.',
  'colc.info.gamut.title': 'Fuori gamut',
  'colc.info.gamut.desc':
    'Alcuni OKLCH non esistono in sRGB. Come fa CSS, si riduce la croma fino a rientrare, senza cambiare luminosità e tinta, e lo strumento te lo segnala.',
  'colc.info.priv.title': 'Dove vanno i dati',
  'colc.info.priv.desc':
    'Tutto avviene in questa pagina. Il link di condivisione contiene solo il colore e le opzioni, nella parte dopo il # che il server non riceve.',
  'guide.color-converter.step.1': 'Scrivi un colore in qualunque formato CSS, oppure usa il selettore.',
  'guide.color-converter.step.2': 'Copia la notazione che ti serve tra HEX, RGB, HSL, OKLCH e le altre.',
  'guide.color-converter.step.3': 'Genera la scala dalla 50 alla 950 o le armonie ed esportale come variabili.',
  'guide.color-converter.q.1': 'Quale formato conviene usare nel CSS?',
  'guide.color-converter.a.1': 'HEX è il più comune e lo capiscono tutti. OKLCH è più comodo per costruire una palette, perché a parità di luminosità i colori sembrano davvero chiari o scuri uguali.',
  'guide.color-converter.q.2': 'Il CMYK va bene per la tipografia?',
  'guide.color-converter.a.2': 'No, è solo un\'indicazione. La stampa dipende da carta e inchiostri: chiedi alla tipografia quale profilo usare e converti con un programma di grafica.',
  'guide.color-converter.q.3': 'Che cosa vuol dire «fuori gamut»?',
  'guide.color-converter.a.3': 'Che quel colore non si può mostrare su uno schermo sRGB, di solito perché è troppo saturo. Viene proposto il più simile tra quelli possibili.',
  'guide.color-converter.q.4': 'A cosa servono le due cifre in più di #RRGGBBAA?',
  'guide.color-converter.a.4': 'Indicano l\'opacità: FF è pieno, 80 circa a metà, 00 trasparente. Per esempio #00000080 è un nero al 50%.',
  'guide.color-converter.privacy': 'I colori vengono convertiti nel tuo browser e nulla viene inviato.',
};

const en: typeof it = {
  'colc.lead':
    'Type a color in any CSS notation or pick it, and see it as HEX, RGB, HSL, HWB, OKLCH, OKLAB and CMYK. Generate the 50-950 shade scale and color harmonies, ready to copy or export as CSS variables and JSON.',
  'colc.input': 'Color',
  'colc.picker': 'Color picker',
  'colc.hint': 'HEX (3, 4, 6 or 8 digits), rgb(), hsl(), hwb(), oklch(), oklab() or a CSS name such as rebeccapurple.',
  'colc.err': 'Color not recognised: try #3b82f6, rgb(59 130 246), hsl(217 91% 60%), oklch(62% 0.19 260) or a CSS name.',
  'colc.gamut':
    'This color is outside the sRGB gamut: it was brought back in by reducing the chroma, keeping lightness and hue. Value used: oklch({value}).',
  'colc.reps': 'Representations',
  'colc.copy': 'Copy {what}',
  'colc.cmyk.note': 'CMYK is only indicative: it is a simple formula with no print color profile, and will not match a print shop\'s.',
  'colc.contrast': 'Check the contrast with this color',
  'colc.shades': 'Shade scale',
  'colc.shades.hint':
    'From 50 (very light) to 950 (almost black), same hue in OKLCH. The highlighted step is your color. Press a swatch to copy its HEX.',
  'colc.harmonies': 'Matching colors',
  'colc.h.complementary': 'Complementary',
  'colc.h.analogous': 'Analogous',
  'colc.h.triadic': 'Triadic',
  'colc.swatch.copy': '{name} {hex}: copy',
  'colc.copied': 'Copied {hex}',
  'colc.export': 'Export the scale',
  'colc.export.as': 'Export format',
  'colc.export.css': 'CSS variables',
  'colc.export.json': 'JSON',
  'colc.name': 'Name',
  'colc.export.copy': 'Copy',
  'colc.info.oklch.title': 'Why OKLCH',
  'colc.info.oklch.desc':
    'In OKLCH perceived lightness is uniform: changing only L gives balanced tints and shades, which HSL does not.',
  'colc.info.gamut.title': 'Out of gamut',
  'colc.info.gamut.desc':
    'Some OKLCH colors do not exist in sRGB. Like CSS does, the chroma is reduced until it fits, keeping lightness and hue, and the tool tells you.',
  'colc.info.priv.title': 'Where the data goes',
  'colc.info.priv.desc':
    'Everything happens on this page. The share link holds only the color and the options, in the part after the # that the server never receives.',
  'guide.color-converter.step.1': 'Type a color in any CSS format, or use the picker.',
  'guide.color-converter.step.2': 'Copy the notation you need among HEX, RGB, HSL, OKLCH and the others.',
  'guide.color-converter.step.3': 'Generate the 50 to 950 scale or the harmonies and export them as variables.',
  'guide.color-converter.q.1': 'Which format is best in CSS?',
  'guide.color-converter.a.1': 'HEX is the most common and everybody understands it. OKLCH is handier for building a palette, because colors with the same lightness really look equally light or dark.',
  'guide.color-converter.q.2': 'Is the CMYK value fine for a print shop?',
  'guide.color-converter.a.2': 'No, it is only an indication. Printing depends on paper and inks: ask the print shop which profile to use and convert with a graphics program.',
  'guide.color-converter.q.3': 'What does "out of gamut" mean?',
  'guide.color-converter.a.3': 'That the color cannot be shown on an sRGB screen, usually because it is too saturated. The most similar possible one is suggested.',
  'guide.color-converter.q.4': 'What are the two extra digits in #RRGGBBAA?',
  'guide.color-converter.a.4': 'They set the opacity: FF is solid, 80 about half, 00 transparent. For example #00000080 is black at 50%.',
  'guide.color-converter.privacy': 'Colors are converted in your browser and nothing is sent.',
};

export const COLOR_CONVERTER_DICTIONARIES: ToolDictionaries = { it, en };
