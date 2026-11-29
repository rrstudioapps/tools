// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nService } from './i18n.service';
import { PDF_SIGN_DICTIONARIES } from '../../tools/pdf-sign/pdf-sign.i18n';

describe('t(): singolare con la chiave .one', () => {
  let i18n: I18nService;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    i18n = TestBed.inject(I18nService);
    i18n.register(PDF_SIGN_DICTIONARIES);
  });

  it('n = 1 usa la variante .one, gli altri numeri il plurale', () => {
    i18n.lang.set('en');
    expect(i18n.t('sign.docInfo', { name: 'a.pdf', n: 1 })).toBe('a.pdf: 1 page');
    expect(i18n.t('sign.docInfo', { name: 'a.pdf', n: 3 })).toBe('a.pdf: 3 pages');
    expect(i18n.t('sign.docInfo', { name: 'a.pdf', n: 0 })).toBe('a.pdf: 0 pages');
    i18n.lang.set('it');
    expect(i18n.t('sign.docInfo', { name: 'a.pdf', n: 1 })).toBe('a.pdf: 1 pagina');
    expect(i18n.t('sign.docInfo', { name: 'a.pdf', n: 2 })).toBe('a.pdf: 2 pagine');
  });

  it('senza variante .one resta il testo normale', () => {
    i18n.lang.set('en');
    expect(i18n.t('sign.prev', { n: 1 })).toBe(i18n.t('sign.prev'));
  });
});
