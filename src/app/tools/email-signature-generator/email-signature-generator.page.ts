// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal, type WritableSignal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_ACCENT, DEFAULT_TEXT, FONTS, GMAIL_LIMIT, TEMPLATES, contrastOnWhite, fieldErrors, isEmpty, signatureDocument,
  signatureHtml, signatureText, validColor, type FieldError, type Fields, type Font, type Labels, type Style, type Template,
} from './email-signature-generator';
import { ESG_DICTIONARIES } from './email-signature-generator.i18n';
import { SHARE_SCHEMA } from './email-signature-generator.share';

interface InputSpec {
  key: Exclude<keyof Fields, 'note'>;
  type: 'text' | 'tel' | 'email' | 'url';
  autocomplete: string;
  max: number;
}

@Component({
  selector: 'app-email-signature-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './email-signature-generator.page.html',
  styleUrl: './email-signature-generator.page.scss',
})
export class EmailSignatureGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly inputs: readonly InputSpec[] = [
    { key: 'name', type: 'text', autocomplete: 'name', max: 100 },
    { key: 'role', type: 'text', autocomplete: 'organization-title', max: 100 },
    { key: 'company', type: 'text', autocomplete: 'organization', max: 100 },
    { key: 'email', type: 'email', autocomplete: 'email', max: 200 },
    { key: 'phone', type: 'tel', autocomplete: 'tel', max: 40 },
    { key: 'mobile', type: 'tel', autocomplete: 'tel', max: 40 },
    { key: 'website', type: 'url', autocomplete: 'url', max: 300 },
    { key: 'linkedin', type: 'url', autocomplete: 'off', max: 300 },
    { key: 'address', type: 'text', autocomplete: 'street-address', max: 200 },
    { key: 'image', type: 'url', autocomplete: 'off', max: 500 },
  ];
  protected readonly fontOptions = Object.keys(FONTS) as Font[];

  protected readonly fields: Record<keyof Fields, WritableSignal<string>> = {
    name: signal(''), role: signal(''), company: signal(''), phone: signal(''), mobile: signal(''), email: signal(''),
    website: signal(''), address: signal(''), linkedin: signal(''), image: signal(''), note: signal(''),
  };
  protected readonly template = signal<Template>('classic');
  protected readonly accent = signal(DEFAULT_ACCENT);
  protected readonly text = signal(DEFAULT_TEXT);
  protected readonly font = signal<Font>('arial');

  protected readonly templates = computed<SegmentOption<Template>[]>(() =>
    TEMPLATES.map((value) => ({ value, label: this.i18n.t('esg.template.' + value) })),
  );

  private readonly values = computed(
    () => Object.fromEntries(Object.entries(this.fields).map(([k, s]) => [k, s()])) as unknown as Fields,
  );
  private readonly labels = computed<Labels>(() => ({
    phone: this.i18n.t('esg.sig.phone'),
    mobile: this.i18n.t('esg.sig.mobile'),
    email: this.i18n.t('esg.sig.email'),
    website: this.i18n.t('esg.sig.website'),
  }));
  private readonly style = computed<Style>(() => ({ template: this.template(), accent: this.accent(), text: this.text(), font: this.font() }));

  protected readonly errors = computed<FieldError[]>(() => fieldErrors(this.values()));
  protected readonly empty = computed(() => isEmpty(this.values()));
  protected readonly html = computed(() => (this.empty() ? '' : signatureHtml(this.values(), this.style(), { labels: this.labels() })));
  private readonly plain = computed(() => signatureText(this.values(), this.labels()));
  protected readonly size = computed(() => this.html().length);
  protected readonly tooLong = computed(() => this.size() > GMAIL_LIMIT);
  protected readonly lowContrast = computed(
    () => contrastOnWhite(validColor(this.accent(), DEFAULT_ACCENT)) < 4.5 || contrastOnWhite(validColor(this.text(), DEFAULT_TEXT)) < 4.5,
  );
  protected readonly hasImage = computed(() => this.fields.image().trim() !== '' && !this.errors().includes('image'));

  /** Solo nel browser: l'anteprima non serve nell'HTML prerenderizzato. */
  protected readonly preview = computed(() => {
    if (!this.browser || this.empty()) return null;
    const signature = signatureHtml(this.values(), this.style(), { labels: this.labels(), preview: true });
    // Unico punto in cui si aggira la sanificazione di Angular (toglierebbe gli stili in linea): tutto il testo
    // dell'utente è codificato da signatureHtml e il documento finisce in un iframe sandbox="".
    return this.sanitizer.bypassSecurityTrustHtml(signatureDocument(signature, this.i18n.lang(), this.i18n.t('esg.preview')));
  });

  protected readonly richState = signal<'' | 'ok' | 'fail'>('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { ...this.fields, template: this.template, accent: this.accent, text: this.text, font: this.font };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(ESG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected set(key: keyof Fields, value: string): void {
    this.fields[key].set(value);
  }

  protected setFont(value: string): void {
    this.font.set(value as Font);
  }

  protected example(): void {
    const values: Partial<Fields> = {
      name: this.i18n.t('esg.sample.name'),
      role: this.i18n.t('esg.sample.role'),
      company: this.i18n.t('esg.sample.company'),
      email: this.i18n.lang() === 'en' ? 'julia.white@example.com' : 'giulia.bianchi@example.com',
      phone: '+39 06 1234567',
      website: 'www.example.com',
      address: this.i18n.t('esg.sample.address'),
    };
    this.clear();
    for (const [key, value] of Object.entries(values)) this.set(key as keyof Fields, value);
  }

  protected clear(): void {
    for (const s of Object.values(this.fields)) s.set('');
    this.richState.set('');
  }

  /** Copia la firma formattata (HTML e testo semplice insieme), da incollare nelle impostazioni del programma di posta. */
  protected async copyRich(): Promise<void> {
    const ok = await writeRich(this.html(), this.plain());
    this.richState.set(ok ? 'ok' : 'fail');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.richState.set(''), 3000);
  }

  protected download(): void {
    const doc = signatureDocument(this.html(), this.i18n.lang(), this.i18n.t('esg.preview'));
    saveBytes(new TextEncoder().encode(doc), this.i18n.t('esg.file'), 'text/html');
  }
}

async function writeRich(html: string, plain: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    // ripiego dove ClipboardItem non c'è: si riempie l'evento «copy»
    let filled = false;
    const onCopy = (e: ClipboardEvent): void => {
      if (!e.clipboardData) return;
      e.clipboardData.setData('text/html', html);
      e.clipboardData.setData('text/plain', plain);
      e.preventDefault();
      filled = true;
    };
    document.addEventListener('copy', onCopy);
    try {
      return document.execCommand('copy') && filled;
    } catch {
      return false;
    } finally {
      document.removeEventListener('copy', onCopy);
    }
  }
}
