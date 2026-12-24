// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { decodeSaml, parseInstant, shortAlgorithm, type DecodeResult, type SignatureInfo, type TimeWindow } from './saml-decoder';
import { SAM_DICTIONARIES } from './saml-decoder.i18n';

/** Campi che contengono un istante: si mostrano anche in forma leggibile. */
const INSTANTS = new Set(['issueInstant', 'authnInstant', 'sessionEnd']);

@Component({
  selector: 'app-saml-decoder',
  imports: [PrivacyNote, CopyButton, Icon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './saml-decoder.page.html',
  styleUrl: './saml-decoder.page.scss',
})
export class SamlDecoderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly result = signal<DecodeResult | null>(null);

  protected readonly decoded = computed(() => {
    const r = this.result();
    return r?.ok ? r : null;
  });
  protected readonly errorText = computed(() => {
    const r = this.result();
    return r && !r.ok ? this.i18n.t('sam.err.' + r.error) : '';
  });

  constructor() {
    this.i18n.register(SAM_DICTIONARIES);
  }

  /** L'ora corrente si legge solo qui, dopo un'azione dell'utente: mai nel prerender. */
  protected onInput(value: string): void {
    this.input.set(value);
    this.result.set(value.trim() === '' ? null : decodeSaml(value, Date.now()));
  }

  protected clear(): void {
    this.onInput('');
  }

  protected download(xml: string): void {
    saveBytes(new TextEncoder().encode(xml), this.i18n.locale().startsWith('it') ? 'messaggio-saml.xml' : 'saml-message.xml', 'application/xml');
  }

  protected instant(value: string): string {
    const t = parseInstant(value);
    if (t === null) return value;
    return new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' }).format(t) + ' UTC';
  }

  protected fieldValue(id: string, value: string): string {
    return INSTANTS.has(id) ? this.instant(value) : value;
  }

  protected windowText(w: TimeWindow): string {
    const parts: string[] = [];
    if (w.notBefore) parts.push(this.i18n.t('sam.from', { date: this.instant(w.notBefore) }));
    if (w.notOnOrAfter) parts.push(this.i18n.t('sam.until', { date: this.instant(w.notOnOrAfter) }));
    return parts.join(' ');
  }

  protected signatureText(s: SignatureInfo): string {
    const text = this.i18n.t('sam.sig.present', { method: s.method || '?', digest: s.digest || '?' });
    return s.certificate ? `${text} ${this.i18n.t('sam.sig.cert')}` : text;
  }

  protected urlSignatureText(alg: string): string {
    return this.i18n.t('sam.sig.url', { method: shortAlgorithm(alg) || '?' });
  }
}
