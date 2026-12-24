// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_ENTRIES, MAX_JSON_CHARS, MAX_LANGUAGES, MAX_LONG, MAX_SHORT, SECTIONS, TEMPLATES, cvTexts, emptyCv, emptyEntry, emptyLanguage,
  fromJson, move, normalizeOrder, outline, toJson,
  type CvData, type CvLabels, type Entry, type Language, type PersonalKey, type SectionKey, type Template,
} from './cv-builder';
import { CVB_DICTIONARIES } from './cv-builder.i18n';
import { SHARE_SCHEMA } from './cv-builder.share';
import { unsupportedChars } from './pdf-flow';

type Kind = 'experience' | 'education';

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const PHOTO_SIDE = 600;

@Component({
  selector: 'app-cv-builder',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cv-builder.page.html',
  styleUrl: './cv-builder.page.scss',
})
export class CvBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly data = signal<CvData>(emptyCv());
  protected readonly busy = signal(false);
  protected readonly pdfError = signal(false);
  protected readonly pages = signal(0);
  protected readonly photoError = signal(false);
  protected readonly jsonError = signal('');
  protected readonly jsonLoaded = signal(false);

  protected readonly maxShort = MAX_SHORT;
  protected readonly maxLong = MAX_LONG;
  protected readonly maxEntries = MAX_ENTRIES;
  protected readonly maxLanguages = MAX_LANGUAGES;
  protected readonly kinds: readonly Kind[] = ['experience', 'education'];
  protected readonly contactFields = [
    { key: 'name', type: 'text', complete: 'name' },
    { key: 'headline', type: 'text', complete: 'organization-title' },
    { key: 'email', type: 'email', complete: 'email' },
    { key: 'phone', type: 'tel', complete: 'tel' },
    { key: 'city', type: 'text', complete: 'address-level2' },
    { key: 'website', type: 'text', complete: 'url' },
  ] as const;
  protected readonly entryFields = [
    { key: 'title', label: true },
    { key: 'org', label: true },
    { key: 'place', label: false },
    { key: 'from', label: false },
    { key: 'to', label: false },
  ] as const;

  protected readonly templates = computed<SegmentOption<Template>[]>(() =>
    TEMPLATES.map((value) => ({ value, label: this.i18n.t('cvb.template.' + value) })),
  );
  private readonly labels = computed<CvLabels>(() => ({
    sections: Object.fromEntries(SECTIONS.map((k) => [k, this.i18n.t('cvb.section.' + k)])) as Record<SectionKey, string>,
    present: this.i18n.t('cvb.present'),
  }));
  protected readonly preview = computed(() => outline(this.data(), this.labels()));
  protected readonly lost = computed(() => unsupportedChars(cvTexts(this.data())).join(' '));
  protected readonly empty = computed(() => this.preview().length === 0 && this.data().personal.name.trim() === '');

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ template: this.data().template, order: this.data().order });
  protected restoreShared(state: ShareData): void {
    const template = TEMPLATES.find((t) => t === state['template']);
    if (template) this.patch({ template });
    const order = state['order'];
    if (Array.isArray(order)) this.patch({ order: normalizeOrder(order) });
  }

  constructor() {
    this.i18n.register(CVB_DICTIONARIES);
  }

  private patch(part: Partial<CvData>): void {
    this.data.update((d) => ({ ...d, ...part }));
    this.pages.set(0);
    this.pdfError.set(false);
    this.jsonLoaded.set(false);
  }

  protected setPersonal(key: PersonalKey, value: string): void {
    this.patch({ personal: { ...this.data().personal, [key]: value } });
  }

  protected setText(key: 'profile' | 'skills' | 'footnote', value: string): void {
    this.patch({ [key]: value });
  }

  protected setTemplate(template: Template): void {
    this.patch({ template });
  }

  protected setEntry<K extends keyof Entry>(kind: Kind, index: number, key: K, value: Entry[K]): void {
    this.patch({ [kind]: this.data()[kind].map((e, i) => (i === index ? { ...e, [key]: value } : e)) });
  }

  protected addEntry(kind: Kind): void {
    if (this.data()[kind].length < MAX_ENTRIES) this.patch({ [kind]: [...this.data()[kind], emptyEntry()] });
  }

  protected removeEntry(kind: Kind, index: number): void {
    this.patch({ [kind]: this.data()[kind].filter((_, i) => i !== index) });
  }

  protected moveEntry(kind: Kind, index: number, delta: -1 | 1): void {
    this.patch({ [kind]: move(this.data()[kind], index, delta) });
  }

  protected setLanguage(index: number, key: keyof Language, value: string): void {
    this.patch({ languages: this.data().languages.map((l, i) => (i === index ? { ...l, [key]: value } : l)) });
  }

  protected addLanguage(): void {
    if (this.data().languages.length < MAX_LANGUAGES) this.patch({ languages: [...this.data().languages, emptyLanguage()] });
  }

  protected removeLanguage(index: number): void {
    this.patch({ languages: this.data().languages.filter((_, i) => i !== index) });
  }

  protected moveSection(index: number, delta: -1 | 1): void {
    this.patch({ order: move(this.data().order, index, delta) });
  }

  /** La foto si ridisegna su un canvas: resta piccola e perde i metadati (posizione, fotocamera). */
  protected async pickPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.photoError.set(false);
    try {
      if (file.size > MAX_PHOTO_BYTES) throw new Error('size');
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas');
        // il JPEG non ha trasparenza: sotto si mette il bianco
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        this.patch({ photo: canvas.toDataURL('image/jpeg', 0.88) });
      } finally {
        bitmap.close();
      }
    } catch {
      this.photoError.set(true);
    }
  }

  protected removePhoto(): void {
    this.patch({ photo: '' });
  }

  private fileName(extension: string): string {
    const base = [this.i18n.t('cvb.file'), this.data().personal.name.trim()].filter(Boolean).join('-');
    return `${safeFileName(base, this.i18n.t('cvb.file'))}.${extension}`;
  }

  protected async download(): Promise<void> {
    if (this.busy() || this.empty()) return;
    this.busy.set(true);
    this.pdfError.set(false);
    this.pages.set(0);
    try {
      const data = this.data();
      const { buildCvPdf } = await import('./cv-builder-pdf');
      const result = await buildCvPdf(data, this.labels());
      saveBytes(result.bytes, this.fileName('pdf'), 'application/pdf');
      this.pages.set(result.pages);
    } catch {
      this.pdfError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected saveJson(): void {
    saveBytes(new TextEncoder().encode(toJson(this.data())), this.fileName('json'), 'application/json');
  }

  protected async openJson(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.jsonError.set('');
    this.jsonLoaded.set(false);
    // un carattere occupa al massimo tre byte UTF-8 per unità: oltre non serve nemmeno leggere
    if (file.size > MAX_JSON_CHARS * 3) {
      this.jsonError.set('tooBig');
      return;
    }
    const result = fromJson(await file.text());
    if (!result.ok) {
      this.jsonError.set(result.error);
      return;
    }
    this.patch(result.data);
    this.photoError.set(false);
    this.jsonLoaded.set(true);
  }

  protected clear(): void {
    const { template, order } = this.data();
    this.patch({ ...emptyCv(), template, order });
    this.photoError.set(false);
    this.jsonError.set('');
  }
}
