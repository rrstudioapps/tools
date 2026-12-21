// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDF_SUFFIX, baseNameOf, pdfFileName } from './pdf-file';

describe('nomi dei PDF prodotti', () => {
  it('in italiano restano quelli di sempre', () => {
    expect(pdfFileName('tax-return-2026', 'protected', 'it')).toBe('tax-return-2026-protetto.pdf');
    expect(pdfFileName('a', 'noBlankPages', 'it')).toBe('a-senza-vuote.pdf');
    expect(pdfFileName('a', { it: '4-per-foglio', en: '4-per-sheet' }, 'it')).toBe('a-4-per-foglio.pdf');
  });
  it('sul sito inglese suffissi in inglese (caso segnalato: «-protetto» in /en/)', () => {
    expect(pdfFileName('tax-return-2026', 'protected', 'en')).toBe('tax-return-2026-protected.pdf');
    expect(pdfFileName('a', 'compressed', 'en')).toBe('a-compressed.pdf');
    expect(pdfFileName('a', 'redacted', 'en')).toBe('a-redacted.pdf');
    expect(pdfFileName('a', { it: '4-per-foglio', en: '4-per-sheet' }, 'en')).toBe('a-4-per-sheet.pdf');
  });
  it('nessun suffisso inglese contiene parole italiane e tutti sono validi nei nomi di file', () => {
    for (const [k, v] of Object.entries(PDF_SUFFIX)) {
      expect(v.en, k).toMatch(/^[a-z0-9-]+$/);
      expect(v.it, k).toMatch(/^[a-z0-9-]+$/);
      expect(v.en, k).not.toBe(v.it);
    }
  });
  it('file senza nome utilizzabile: ripiego nella lingua della pagina', () => {
    expect(baseNameOf('.pdf')).toBe('');
    expect(pdfFileName(baseNameOf('.pdf'), 'split', 'en')).toBe('document-split.pdf');
    expect(pdfFileName(baseNameOf('.pdf'), 'split', 'it')).toBe('documento-diviso.pdf');
    expect(baseNameOf('Contratto 2026.PDF')).toBe('Contratto 2026');
  });
});
