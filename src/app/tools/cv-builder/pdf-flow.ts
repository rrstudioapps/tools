// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Parti comuni ai PDF di testo (curriculum, ricevute, verbali): caratteri dei font standard e impaginazione a blocchi.
import { rgb, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';
import { toPdfText, wrapText } from '../invoice-generator/invoice-generator-pdf';

export const A4 = { w: 595.28, h: 841.89 };
export const INK = rgb(0.1, 0.1, 0.1);
export const MUTED = rgb(0.38, 0.38, 0.38);
export const RULE = rgb(0.7, 0.7, 0.7);

/** Caratteri di WinAnsi oltre ad ASCII stampabile e Latin-1 (posizioni 0x80-0x9F). */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
/** Spazi sottili che nel PDF diventano spazi normali: non è una perdita. */
const THIN_SPACES = new Set([0x2007, 0x2009, 0x202f]);

/** Caratteri (senza ripetizioni) che i font standard del PDF non sanno scrivere: la pagina li segnala prima del download. */
export function unsupportedChars(texts: readonly string[]): string[] {
  const out = new Set<string>();
  for (const text of texts) {
    for (const ch of text.normalize('NFC')) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) || WIN_ANSI_EXTRA.has(ch) || THIN_SPACES.has(cp)) continue;
      // i controlli C1 si scartano senza avviso: non si vedono
      if (cp < 0xa0) continue;
      out.add(ch);
    }
  }
  return [...out];
}

/** Pezzo di pagina alto `h`: `keep` lo tiene sulla stessa pagina del blocco successivo, `gap` è lo spazio sopra. */
export interface Block {
  h: number;
  gap?: number;
  keep?: boolean;
  /** Intestazione ripetuta se il blocco finisce in cima a una pagina nuova (righe di una tabella). */
  head?: { h: number; draw: (page: PDFPage, top: number) => void };
  draw: (page: PDFPage, top: number) => void;
}

export interface Placement {
  page: number;
  /** Distanza dall'inizio dell'area utile. */
  y: number;
  /** Il blocco apre una pagina nuova e va preceduto dalla sua intestazione. */
  head?: true;
}

/**
 * Decide pagina e posizione di ogni blocco. I blocchi legati da `keep` passano insieme alla pagina nuova
 * (un titolo non resta mai in fondo da solo); una catena più alta di una pagina si spezza dove serve.
 */
export function paginate(blocks: readonly Pick<Block, 'h' | 'gap' | 'keep' | 'head'>[], height: number): Placement[] {
  const out: Placement[] = [];
  let page = 0;
  let y = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    let broke = false;
    if (y > 0) {
      let need = (b.gap ?? 0) + b.h;
      for (let j = i; blocks[j].keep && j + 1 < blocks.length; j++) need += (blocks[j + 1].gap ?? 0) + blocks[j + 1].h;
      // dentro una catena già iniziata su questa pagina non si va a capo, se non perché il blocco non ci sta
      const inChain = i > 0 && blocks[i - 1].keep === true;
      const fitsAlone = y + (b.gap ?? 0) + b.h <= height;
      if (!fitsAlone || (!inChain && y + need > height && need <= height)) {
        page++;
        y = 0;
        broke = true;
      }
    }
    if (broke && b.head) {
      out.push({ page, y: b.head.h, head: true });
      y = b.head.h + b.h;
      continue;
    }
    if (y > 0) y += b.gap ?? 0;
    out.push({ page, y });
    y += b.h;
  }
  return out;
}

/** Aggiunge al documento le pagine A4 che servono e disegna i blocchi. */
export function renderBlocks(doc: PDFDocument, blocks: readonly Block[], margin: number): PDFPage[] {
  const places = paginate(blocks, A4.h - margin * 2);
  const count = places.length ? places[places.length - 1].page + 1 : 1;
  const pages = Array.from({ length: count }, () => doc.addPage([A4.w, A4.h]));
  blocks.forEach((b, i) => {
    const { page, y, head } = places[i];
    if (head) b.head?.draw(pages[page], A4.h - margin);
    b.draw(pages[page], A4.h - margin - y);
  });
  return pages;
}

/** «testo · 2/3» in basso a destra, solo se le pagine sono più di una. */
export function pageNumbers(pages: readonly PDFPage[], label: string, font: PDFFont, margin: number): void {
  if (pages.length < 2) return;
  const safe = safeText(font);
  pages.forEach((page, i) => {
    const s = safe([label, `${i + 1}/${pages.length}`].filter(Boolean).join('  ·  '));
    page.drawText(s, { x: A4.w - margin - font.widthOfTextAtSize(s, 8), y: margin / 2, size: 8, font, color: MUTED });
  });
}

export interface TextStyle {
  font: PDFFont;
  size: number;
  color?: ReturnType<typeof rgb>;
}

/** Scrittura sicura con i font standard: ciò che non esiste in WinAnsi è sostituito (e segnalato dalla pagina). */
export function safeText(font: PDFFont): (s: string) => string {
  const allowed = new Set(font.getCharacterSet());
  return (s) => toPdfText(s.normalize('NFC'), allowed);
}

export interface ParagraphOptions {
  x: number;
  width: number;
  gap?: number;
  /** Lega il paragrafo al blocco successivo. */
  keep?: boolean;
  align?: 'left' | 'center' | 'right';
}

/** Un blocco per riga. Restano unite le prime due e le ultime due righe (niente righe orfane). */
export function paragraph(text: string, style: TextStyle, opts: ParagraphOptions): Block[] {
  const safe = safeText(style.font)(text);
  if (safe.trim() === '') return [];
  const measure = (s: string) => style.font.widthOfTextAtSize(s, style.size);
  const lines = wrapText(safe, opts.width, measure);
  return lines.map((line, i) => ({
    h: style.size * 1.35,
    gap: i === 0 ? opts.gap : 0,
    keep: i === lines.length - 1 ? opts.keep : i === 0 || i === lines.length - 2,
    draw: (page, top) => {
      const free = opts.width - measure(line);
      const x = opts.x + (opts.align === 'center' ? free / 2 : opts.align === 'right' ? free : 0);
      page.drawText(line, { x, y: top - style.size, size: style.size, font: style.font, color: style.color ?? INK });
    },
  }));
}
