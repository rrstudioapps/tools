// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { emptyCv, emptyEntry, fromJson, move, normalizeOrder, outline, period, toJson, MAX_ENTRIES, type CvData, type CvLabels } from './cv-builder';
import { buildCvPdf } from './cv-builder-pdf';
import { paginate, unsupportedChars } from './pdf-flow';

const labels: CvLabels = {
  sections: { profile: 'Profilo', experience: 'Esperienze', education: 'Formazione', languages: 'Lingue', skills: 'Competenze' },
  present: 'oggi',
};

/** Testo di ogni pagina: le stringhe scritte da pdf-lib (esadecimali, WinAnsi). */
async function pagesText(bytes: Uint8Array): Promise<string[][]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs = (contents as unknown as { asArray?: () => unknown[] })?.asArray?.() ?? [contents];
    const raw = refs
      .map((r) => doc.context.lookup(r as never))
      .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
      .map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
      .join('\n');
    return [...raw.matchAll(/<([0-9A-F]*)> Tj/g)].map((m) =>
      new TextDecoder('windows-1252').decode(new Uint8Array(m[1].match(/../g)?.map((h) => parseInt(h, 16)) ?? [])),
    );
  });
}

function sample(patch: Partial<CvData> = {}): CvData {
  const cv = emptyCv();
  cv.personal = { name: 'Niccolò Però', headline: 'Sviluppatore', email: 'n@example.com', phone: '', city: 'Torino', website: '' };
  cv.profile = 'Dieci anni di esperienza.';
  cv.experience = [{ ...emptyEntry(), title: 'Analista', org: 'Acme', from: '2020', current: true, text: 'Riga uno.\nRiga due.' }];
  cv.skills = 'TypeScript\nSQL';
  return { ...cv, ...patch };
}

describe('dati', () => {
  it('periodo: intervallo, in corso, una sola data', () => {
    expect(period({ ...emptyEntry(), from: '2019', to: '2021' }, 'oggi')).toBe('2019 – 2021');
    expect(period({ ...emptyEntry(), from: '2019', to: '2021', current: true }, 'oggi')).toBe('2019 – oggi');
    expect(period({ ...emptyEntry(), to: '2021' }, 'oggi')).toBe('2021');
    expect(period(emptyEntry(), 'oggi')).toBe('');
  });
  it('ordine delle sezioni: doppioni e ignoti fuori, mancanti in coda; spostamento ai bordi', () => {
    expect(normalizeOrder(['skills', 'x', 'skills', 'profile'])).toEqual(['skills', 'profile', 'experience', 'education', 'languages']);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(move([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
    expect(move([1, 2, 3], 1, 1)).toEqual([1, 3, 2]);
  });
  it('struttura: niente sezioni o voci vuote, ordine rispettato', () => {
    expect(outline(emptyCv(), labels)).toEqual([]);
    const o = outline(sample({ order: ['skills', 'experience', 'profile', 'education', 'languages'] }), labels);
    expect(o.map((s) => s.key)).toEqual(['skills', 'experience', 'profile']);
    expect(o[0].items.map((i) => i.text)).toEqual(['• TypeScript', '• SQL']);
    expect(o[1].items[0]).toEqual({ head: 'Analista', sub: 'Acme', meta: '2020 – oggi', text: 'Riga uno.\nRiga due.' });
  });
  it('JSON: andata e ritorno', () => {
    const cv = sample({ template: 'compact', photo: 'data:image/jpeg;base64,AAAA' });
    expect(fromJson(toJson(cv))).toEqual({ ok: true, data: cv });
  });
  it('JSON: errori senza tagli silenziosi', () => {
    expect(fromJson('{')).toEqual({ ok: false, error: 'syntax' });
    expect(fromJson('[]')).toEqual({ ok: false, error: 'format' });
    expect(fromJson('{"app":"altro","version":1,"data":{}}')).toEqual({ ok: false, error: 'format' });
    const wrap = (data: object) => JSON.stringify({ app: 'rrstudio-cv', version: 1, data: { personal: {}, ...data } });
    expect(fromJson(wrap({ profile: 'x'.repeat(4001) }))).toEqual({ ok: false, error: 'limits' });
    expect(fromJson(wrap({ experience: Array(MAX_ENTRIES + 1).fill({}) }))).toEqual({ ok: false, error: 'limits' });
    expect(fromJson(wrap({ profile: 5 }))).toEqual({ ok: false, error: 'format' });
    expect(fromJson(wrap({ photo: 'https://example.com/a.jpg' }))).toEqual({ ok: false, error: 'format' });
    expect(fromJson(wrap({ photo: 'data:image/svg+xml;base64,AAAA' }))).toEqual({ ok: false, error: 'format' });
    expect(fromJson('x'.repeat(3_000_001))).toEqual({ ok: false, error: 'tooBig' });
  });
  it('caratteri fuori WinAnsi: segnalati una volta, gli accenti italiani no', () => {
    expect(unsupportedChars(['àèéìòù € — “ok” • ·', 'e\u0301'])).toEqual([]);
    expect(unsupportedChars(['Łukasz Wałęsa 😀', 'ł'])).toEqual(['Ł', 'ł', 'ę', '😀']);
  });
});

describe('impaginazione', () => {
  const b = (h: number, keep = false) => ({ h, keep });
  it('un titolo passa alla pagina nuova insieme a ciò che segue', () => {
    expect(paginate([b(70), b(10, true), b(30)], 100).map((p) => p.page)).toEqual([0, 1, 1]);
  });
  it('catena più alta della pagina: si spezza, senza ciclare', () => {
    expect(paginate([b(60, true), b(60, true), b(60)], 100).map((p) => p.page)).toEqual([0, 1, 2]);
  });
  it('lo spazio sopra non conta in cima alla pagina', () => {
    expect(paginate([{ h: 90 }, { h: 20, gap: 15 }], 100)[1]).toEqual({ page: 1, y: 0 });
  });
});

describe('PDF', () => {
  it('i tre modelli: testo selezionabile, una pagina', async () => {
    for (const template of ['classic', 'modern', 'compact'] as const) {
      const r = await buildCvPdf(sample({ template }), labels);
      const pages = await pagesText(r.bytes);
      expect(r.pages).toBe(1);
      expect(pages.length).toBe(1);
      const all = pages[0].join('\n');
      for (const s of ['Niccolò Però', 'PROFILO', 'ESPERIENZE', 'Analista', '2020 – oggi', 'Riga due.', '• SQL']) expect(all).toContain(s);
      expect(all).not.toContain('FORMAZIONE');
    }
  });
  it('più pagine: nessun testo perso, nessun titolo in fondo da solo, numeri di pagina', async () => {
    for (const template of ['classic', 'modern', 'compact'] as const) {
      for (const n of [7, 9, 12, 25]) {
        const experience = Array.from({ length: n }, (_, i) => ({ ...emptyEntry(), title: `Ruolo ${i}`, org: 'Ditta', from: '2001', to: '2002', text: `attività ${i}\nfine ${i}` }));
        const education = [{ ...emptyEntry(), title: 'Laurea' }];
        const r = await buildCvPdf(sample({ template, experience, education }), labels);
        const pages = await pagesText(r.bytes);
        expect(pages.length).toBe(r.pages);
        const all = pages.flat();
        for (let i = 0; i < n; i++) expect(all).toContain(`fine ${i}`);
        pages.forEach((p, i) => {
          const body = r.pages > 1 ? p.slice(0, -1) : p;
          expect(['PROFILO', 'ESPERIENZE', 'FORMAZIONE', 'COMPETENZE']).not.toContain(body.at(-1));
          expect(body.at(-1)).not.toMatch(/^Ruolo /);
          if (r.pages > 1) expect(p.at(-1)).toContain(`${i + 1}/${r.pages}`);
        });
      }
    }
  });
  it('caratteri non scrivibili sostituiti, mai cancellati', async () => {
    const cv = sample({ profile: 'Łódź 😀 cafe\u0301' });
    const all = (await pagesText((await buildCvPdf(cv, labels)).bytes)).flat();
    expect(all).toContain('?ódz ? café');
  });
  it('foto PNG incorporata', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpUHQAAAABJRU5ErkJggg==';
    const r = await buildCvPdf(sample({ photo: png }), labels);
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getPage(0).node.Resources()?.toString()).toContain('XObject');
  });
});
