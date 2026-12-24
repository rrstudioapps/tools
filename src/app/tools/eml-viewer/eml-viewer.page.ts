// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_HTML_CHARS, sanitizeEmailHtml, type SafeHtmlResult } from './eml-html';
import { MAX_FILE_BYTES, extensionFor, isRiskyName, neutralizeBidi, parseEmail, toBinary, type Attachment, type Email } from './eml-viewer';
import { EML_DICTIONARIES } from './eml-viewer.i18n';
import { SHARE_SCHEMA, VIEWS } from './eml-viewer.share';

type View = (typeof VIEWS)[number];

const MAX_TEXT_CHARS = 200_000;
const MAX_INLINE_IMAGE_BYTES = 5 * 1024 * 1024;
const INLINE_TYPES = /^image\/(png|jpeg|gif|webp|bmp)$/;

interface Message {
  id: number;
  email: Email;
  safe: SafeHtmlResult | null;
  frame: SafeHtml | null;
}

@Component({
  selector: 'app-eml-viewer',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './eml-viewer.page.html',
  styleUrl: './eml-viewer.page.scss',
})
export class EmlViewerPage {
  protected readonly i18n = inject(I18nService);
  private readonly sanitizer = inject(DomSanitizer);

  /** Messaggio aperto e, sotto, quelli da cui si è arrivati (messaggi allegati). */
  private readonly stack = signal<readonly Message[]>([]);
  protected readonly message = computed(() => this.stack()[this.stack().length - 1] ?? null);
  protected readonly nested = computed(() => this.stack().length > 1);
  protected readonly view = signal<View>('html');
  protected readonly errorKey = signal('');
  private loadId = 0;
  private nextId = 0;

  protected readonly views = computed<SegmentOption<View>[]>(() => [
    { value: 'html', label: this.i18n.t('eml.view.html') },
    { value: 'text', label: this.i18n.t('eml.view.text') },
  ]);

  protected readonly shownView = computed<View>(() => {
    const m = this.message();
    if (!m) return this.view();
    if (!m.frame) return 'text';
    return m.email.text ? this.view() : 'html';
  });

  protected readonly text = computed(() => this.message()?.email.text.slice(0, MAX_TEXT_CHARS) ?? '');
  protected readonly textCut = computed(() => (this.message()?.email.text.length ?? 0) > MAX_TEXT_CHARS);
  protected readonly htmlCut = computed(() => (this.message()?.email.html.length ?? 0) > MAX_HTML_CHARS);

  protected readonly summary = computed(() => {
    const e = this.message()?.email;
    if (!e) return [];
    return [
      { key: 'eml.h.from', value: e.from, id: 'eml-from' },
      { key: 'eml.h.to', value: e.to, id: 'eml-to' },
      { key: 'eml.h.cc', value: e.cc, id: 'eml-cc' },
      { key: 'eml.h.replyTo', value: e.replyTo, id: 'eml-reply-to' },
      { key: 'eml.h.date', value: e.date, id: 'eml-date' },
      { key: 'eml.h.subject', value: e.subject, id: 'eml-subject' },
    ].filter((row) => row.value !== '');
  });

  protected readonly attachments = computed(() => {
    const e = this.message()?.email;
    return (e?.attachments ?? []).map((a, i) => {
      const name = a.name || `${this.i18n.t('eml.att.defaultName')}-${i + 1}.${extensionFor(a.type)}`;
      return { data: a, name, size: this.formatSize(a.size), risky: isRiskyName(name), isEmail: a.type === 'message/rfc822' || /\.eml$/i.test(name) };
    });
  });

  protected readonly hops = computed(() =>
    (this.message()?.email.hops ?? []).map((h) => ({
      ...h,
      when: h.time === null ? '' : new Date(h.time).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    })),
  );

  protected readonly headerText = computed(() => (this.message()?.email.headers ?? []).map((h) => `${h.name}: ${h.value}`).join('\n'));
  protected readonly links = computed(() => (this.message()?.safe?.links ?? []).map((l) => ({ text: neutralizeBidi(l.text), url: neutralizeBidi(l.url) })));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ view: this.view() });

  constructor() {
    this.i18n.register(EML_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const v = VIEWS.find((x) => x === data['view']);
    if (v) this.view.set(v);
  }

  protected async loadFile(file: File): Promise<void> {
    const id = ++this.loadId;
    if (file.size > MAX_FILE_BYTES) {
      this.fail('tooBig');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id === this.loadId) this.open(bytes, false);
    } catch {
      if (id === this.loadId) this.fail('read');
    }
  }

  protected openAttached(a: Attachment): void {
    this.open(a.bytes, true);
  }

  protected back(): void {
    this.errorKey.set('');
    this.stack.update((s) => s.slice(0, -1));
  }

  protected clear(): void {
    this.loadId++;
    this.stack.set([]);
    this.errorKey.set('');
  }

  protected download(a: Attachment, name: string): void {
    // sempre come file generico: il browser non deve mai interpretare il contenuto di un allegato
    saveBytes(a.bytes, name, 'application/octet-stream');
  }

  private fail(code: string): void {
    this.stack.set([]);
    this.errorKey.set('eml.err.' + code);
  }

  private open(bytes: Uint8Array, child: boolean): void {
    let message: Message;
    try {
      const parsed = parseEmail(bytes);
      if (!parsed.ok) {
        if (child) this.errorKey.set('eml.err.' + parsed.error);
        else this.fail(parsed.error);
        return;
      }
      const email = parsed.email;
      const safe = email.html ? sanitizeEmailHtml(email.html, this.inlineImages(email)) : null;
      // Unico punto in cui si aggira la sanificazione di Angular (che toglierebbe CSP e stili): il documento è stato
      // ricostruito da sanitizeEmailHtml e finisce in un iframe sandbox="" senza script né stessa origine.
      message = { id: ++this.nextId, email, safe, frame: safe ? this.sanitizer.bypassSecurityTrustHtml(safe.document) : null };
    } catch {
      if (child) this.errorKey.set('eml.err.read');
      else this.fail('read');
      return;
    }
    this.errorKey.set('');
    this.stack.update((s) => (child ? [...s, message] : [message]));
  }

  private inlineImages(email: Email): Map<string, string> {
    const map = new Map<string, string>();
    for (const a of email.attachments) {
      if (a.contentId && INLINE_TYPES.test(a.type) && a.size <= MAX_INLINE_IMAGE_BYTES) map.set(a.contentId, `data:${a.type};base64,${btoa(toBinary(a.bytes))}`);
    }
    return map;
  }

  private formatSize(n: number): string {
    const nf = new Intl.NumberFormat(this.i18n.lang() === 'it' ? 'it-IT' : 'en-US', { maximumFractionDigits: 1 });
    if (n < 1024) return `${nf.format(n)} B`;
    return n < 1024 * 1024 ? `${nf.format(n / 1024)} kB` : `${nf.format(n / (1024 * 1024))} MB`;
  }
}
