// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import {
  DEFAULT_ACCENT, TEMPLATES, contrastOnWhite, escapeHtml, fieldErrors, imageUrl, isEmail, isEmpty, signatureDocument,
  signatureHtml, signatureText, telHref, validColor, webUrl, type Fields, type Style,
} from './email-signature-generator';

const fields: Fields = {
  name: 'Ada Rossi', role: 'Designer', company: 'Studio <X>', phone: '+39 (0) 6 123456', mobile: '', email: 'ada@example.com',
  website: 'example.com', address: 'Via Roma 1', linkedin: '', image: '', note: '',
};
const style: Style = { template: 'classic', accent: '#1d4ed8', text: '#1f2937', font: 'arial' };
const labels = { phone: 'Tel.', mobile: 'Cell.', email: 'Email', website: 'Web' };
const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

describe('email-signature-generator', () => {
  it('accetta solo indirizzi http e https', () => {
    expect(webUrl('example.com')).toBe('https://example.com/');
    expect(webUrl('http://example.com/a')).toBe('http://example.com/a');
    expect(webUrl('example.com:8080/x')).toBe('https://example.com:8080/x');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com', 'ciao', 'a b.com', 'https://u:p@example.com', ''])
      expect(webUrl(bad)).toBeNull();
    expect(imageUrl('http://example.com/a.png')).toBeNull();
    expect(imageUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
  });

  it('controlla email e telefono', () => {
    expect(isEmail('a.b+c@example.co.uk')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail('a@b.it?subject=x')).toBe(false);
    expect(telHref('+39 (0) 6 12-34')).toBe('tel:+3961234');
    expect(telHref('(06) 1234')).toBe('tel:061234');
    expect(telHref('interno')).toBeNull();
  });

  it('segnala i campi non validi', () => {
    expect(fieldErrors(fields)).toEqual([]);
    expect(fieldErrors({ ...fields, email: 'x', website: 'javascript:x', linkedin: 'no', image: 'http://a.it/i.png' }))
      .toEqual(['email', 'website', 'linkedin', 'image']);
  });

  it.each(TEMPLATES)('il modello %s usa tabelle di presentazione ed evita l’HTML inserito', (template) => {
    const doc = parse(signatureHtml({ ...fields, name: '<img src=x onerror=1>', note: 'riga 1\nriga 2' }, { ...style, template }, { labels }));
    expect(doc.querySelectorAll('img, script')).toHaveLength(0);
    expect(doc.body.textContent).toContain('<img src=x onerror=1>');
    expect(doc.body.textContent).toContain('Studio <X>');
    expect([...doc.querySelectorAll('table')].every((t) => t.getAttribute('role') === 'presentation')).toBe(true);
    expect([...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['tel:+396123456', 'mailto:ada@example.com', 'https://example.com/']);
    expect(doc.querySelector('br')).not.toBeNull();
  });

  it('non carica l’immagine nell’anteprima e la mette nel codice', () => {
    const f = { ...fields, image: 'https://example.com/a.png' };
    expect(parse(signatureHtml(f, style, { labels, preview: true })).querySelector('img')).toBeNull();
    expect(parse(signatureHtml(f, style, { labels })).querySelector('img')?.getAttribute('src')).toBe('https://example.com/a.png');
    expect(signatureHtml(fields, style, { labels })).not.toContain('<img');
  });

  it('lascia fuori i collegamenti non validi e i colori non validi', () => {
    const html = signatureHtml({ ...fields, website: 'javascript:alert(1)' }, { ...style, accent: 'red;x' }, { labels });
    expect(html).not.toContain('javascript');
    expect(html).toContain(DEFAULT_ACCENT);
    expect(validColor('#AABBCC', '#000000')).toBe('#aabbcc');
  });

  it('prepara la versione di solo testo', () => {
    expect(signatureText({ ...fields, linkedin: 'linkedin.com/in/ada' }, labels)).toBe(
      '-- \nAda Rossi\nDesigner · Studio <X>\nTel. +39 (0) 6 123456\nEmail ada@example.com\nWeb example.com\nhttps://linkedin.com/in/ada\nVia Roma 1',
    );
  });

  it('calcola il contrasto sul bianco (valori WCAG)', () => {
    expect(contrastOnWhite('#000000')).toBeCloseTo(21, 5);
    expect(contrastOnWhite('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastOnWhite('#767676')).toBeGreaterThanOrEqual(4.5);
    expect(contrastOnWhite('#777777')).toBeLessThan(4.5);
  });

  it('riconosce la firma vuota e crea il documento', () => {
    const empty = Object.fromEntries(Object.keys(fields).map((k) => [k, ' '])) as unknown as Fields;
    expect(isEmpty(empty)).toBe(true);
    expect(isEmpty(fields)).toBe(false);
    expect(escapeHtml('"a"&\'b\'')).toBe('&#34;a&#34;&#38;&#39;b&#39;');
    expect(parse(signatureDocument('<p>x</p>', 'it', 'Firma')).title).toBe('Firma');
  });
});
