// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import {
  buildDoc, duration, emptyMinutes, escapeMarkdown, formatDuration, isEmptyDoc, lines, toMarkdown, toPlainText,
  type Minutes, type MinutesLabels,
} from './meeting-minutes';
import { buildMinutesPdf } from './meeting-minutes-pdf';

const labels: MinutesLabels = {
  heading: 'Verbale', date: 'Data', time: 'Orario', duration: 'Durata', place: 'Luogo', chair: 'Presiede', secretary: 'Verbalizza',
  present: 'Presenti', absent: 'Assenti', agenda: 'Ordine del giorno', notes: 'Discussione', decisions: 'Decisioni', actions: 'Azioni',
  what: 'Azione', who: 'Responsabile', due: 'Scadenza', next: 'Prossima riunione',
};
const sample = (patch: Partial<Minutes> = {}): Minutes => ({
  ...emptyMinutes(), title: 'Consiglio di marzo', date: '2026-03-05', start: '18:00', end: '19:30', present: 'Anna\n\n Luca ',
  agenda: 'Bilancio\nSede', decisions: 'Approvato il bilancio', actions: [{ what: 'Inviare il verbale', who: 'Luca', due: '2026-03-10' }], ...patch,
});

async function pagesText(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs = (contents as unknown as { asArray?: () => unknown[] })?.asArray?.() ?? [contents];
    const raw = refs
      .map((r) => doc.context.lookup(r as never))
      .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
      .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
      .join('\n');
    return [...raw.matchAll(/<([0-9A-F]*)> Tj/g)]
      .map((m) => new TextDecoder('windows-1252').decode(new Uint8Array(m[1].match(/../g)?.map((h) => parseInt(h, 16)) ?? [])))
      .join('\n');
  });
}

describe('durata', () => {
  it('nello stesso giorno, con errori', () => {
    expect(duration('18:00', '19:30')).toEqual({ kind: 'ok', minutes: 90 });
    expect(duration('09:00', '09:00')).toEqual({ kind: 'ok', minutes: 0 });
    expect(duration('19:00', '18:00')).toEqual({ kind: 'invalid' });
    expect(duration('', '18:00')).toEqual({ kind: 'none' });
    expect(duration('25:00', '26:00')).toEqual({ kind: 'none' });
    expect([formatDuration(90), formatDuration(45), formatDuration(120), formatDuration(0)]).toEqual(['1 h 30 min', '45 min', '2 h', '0 min']);
  });
});

describe('documento', () => {
  it('righe pulite e parti vuote tolte', () => {
    expect(lines(' a \n\n b')).toEqual(['a', 'b']);
    expect(isEmptyDoc(buildDoc(emptyMinutes(), labels))).toBe(true);
    const d = buildDoc(sample(), labels);
    expect(d.sections.map((s) => s.title)).toEqual(['Presenti', 'Ordine del giorno', 'Decisioni', 'Azioni']);
    expect(d.facts.map((f) => f.value)).toEqual(['05/03/2026', '18:00 – 19:30', '1 h 30 min']);
    expect(buildDoc(sample({ end: '17:00' }), labels).facts.map((f) => f.label)).not.toContain('Durata');
  });
  it('testo semplice', () => {
    const text = toPlainText(buildDoc(sample(), labels), labels);
    expect(text).toContain('VERBALE: Consiglio di marzo\n');
    expect(text).toContain('PRESENTI\n- Anna\n- Luca\n');
    expect(text).toContain('ORDINE DEL GIORNO\n1. Bilancio\n2. Sede\n');
    expect(text).toContain('1. Inviare il verbale — Responsabile: Luca — Scadenza: 10/03/2026\n');
  });
  it('Markdown: struttura e testo dell\'utente reso innocuo', () => {
    const md = toMarkdown(buildDoc(sample({ notes: '# non un titolo\n<b>x</b>', actions: [{ what: 'a | b', who: '', due: '' }] }), labels), labels);
    expect(md).toContain('# Verbale: Consiglio di marzo\n');
    expect(md).toContain('- **Durata:** 1 h 30 min');
    expect(md).toContain('1. Bilancio\n2. Sede');
    expect(md).toContain('\\# non un titolo  \n\\<b\\>x\\</b\\>');
    expect(md).toContain('| a \\| b |  |  |');
    expect(escapeMarkdown('1. primo')).toBe('1\\. primo');
    expect(escapeMarkdown('12.30 inizio')).toBe('12.30 inizio');
    expect(escapeMarkdown('- *x*')).toBe('\\- \\*x\\*');
  });
});

describe('PDF', () => {
  it('breve: una pagina con tutte le parti e le firme', async () => {
    const pages = await pagesText(await buildMinutesPdf(buildDoc(sample(), labels), labels, true));
    expect(pages.length).toBe(1);
    for (const s of ['VERBALE', 'Consiglio di marzo', 'Durata: 1 h 30 min', 'Anna', '2.', 'Sede', 'Approvato il bilancio', 'Inviare il verbale', '10/03/2026', 'Presiede', 'Verbalizza']) {
      expect(pages[0]).toContain(s);
    }
  });
  it('lungo: più pagine, intestazione della tabella ripetuta, niente di perso', async () => {
    const actions = Array.from({ length: 60 }, (_, i) => ({ what: `Compito ${i + 1}`, who: 'Luca', due: '' }));
    const doc = buildDoc(sample({ notes: Array.from({ length: 50 }, (_, i) => `Intervento ${i + 1}`).join('\n'), actions }), labels);
    const pages = await pagesText(await buildMinutesPdf(doc, labels, false));
    expect(pages.length).toBeGreaterThan(2);
    const all = pages.join('\n');
    for (let i = 1; i <= 60; i++) expect(all).toMatch(new RegExp(`\\nCompito ${i}\\n`));
    for (let i = 1; i <= 50; i++) expect(all).toContain(`Intervento ${i}`);
    for (const p of pages.filter((p) => /Compito \d/.test(p))) expect(p).toContain('Responsabile');
    for (const p of pages) expect(p).not.toMatch(/(Discussione|Azioni)\nVerbale|Discussione\n[^\n]*\d+\/\d+$/);
    expect(all).not.toContain('Presiede');
  });
});
