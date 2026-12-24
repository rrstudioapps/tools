// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MTG_DICTIONARIES } from './meta-tag-generator.i18n';
import { SHARE_SCHEMA } from './meta-tag-generator.share';
import {
  CARD_TYPES, DESC_MAX, DESC_MIN, EMPTY_META, PAGE_TYPES, TITLE_MAX, absoluteUrl, buildMetaTags, charCount, checkMeta, isColor, truncate,
  type IssueCode, type MetaInput,
} from './meta-tag-generator';

type TextKey = { [K in keyof MetaInput]: MetaInput[K] extends string ? K : never }[keyof MetaInput];
type FlagKey = { [K in keyof MetaInput]: MetaInput[K] extends boolean ? K : never }[keyof MetaInput];

@Component({
  selector: 'app-meta-tag-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meta-tag-generator.page.html',
  styleUrl: './meta-tag-generator.page.scss',
})
export class MetaTagGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly pageTypes = PAGE_TYPES;
  protected readonly cardTypes = CARD_TYPES;
  protected readonly titleMax = TITLE_MAX;
  protected readonly descMin = DESC_MIN;
  protected readonly descMax = DESC_MAX;
  protected readonly robots: readonly FlagKey[] = ['index', 'follow', 'noarchive', 'nosnippet', 'largePreview'];

  protected readonly meta = signal<MetaInput>({ ...EMPTY_META });
  protected readonly output = computed(() => buildMetaTags(this.meta()));
  protected readonly titleCount = computed(() => charCount(this.meta().title));
  protected readonly descCount = computed(() => charCount(this.meta().description));
  /** Finché il modulo è vuoto non si elencano i problemi. */
  protected readonly touched = computed(() => {
    const m = this.meta();
    return [m.title, m.description, m.url, m.image, m.locale, m.twitterSite, m.themeLight, m.themeDark].some((v) => v.trim() !== '');
  });
  protected readonly issues = computed(() => (this.touched() ? checkMeta(this.meta()) : []));
  private readonly codes = computed(() => new Set(this.issues().map((i) => i.code)));

  protected readonly preview = computed(() => {
    const m = this.meta();
    const url = absoluteUrl(m.url);
    return {
      host: url?.hostname ?? 'example.com',
      crumbs: url ? [url.hostname, ...url.pathname.split('/').filter(Boolean)].join(' › ') : 'example.com',
      title: truncate(m.title, TITLE_MAX) || this.i18n.t('mtg.preview.noTitle'),
      description: truncate(m.description, DESC_MAX) || this.i18n.t('mtg.preview.noDesc'),
      image: absoluteUrl(m.image) ? m.image.trim() : '',
    };
  });
  protected readonly swatches = computed(() =>
    (['themeLight', 'themeDark'] as const).filter((k) => isColor(this.meta()[k])).map((k) => ({ key: k, value: this.meta()[k].trim() })),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.meta() });

  constructor() {
    this.i18n.register(MTG_DICTIONARIES);
  }

  /** `data` è già filtrato dallo schema: tipi e valori ammessi. */
  protected restoreShared(data: ShareData): void {
    this.meta.set({ ...EMPTY_META, ...(data as Partial<MetaInput>) });
  }

  protected setText(key: TextKey, value: string): void {
    this.meta.update((m) => ({ ...m, [key]: value }));
  }

  protected setFlag(key: FlagKey, value: boolean): void {
    this.meta.update((m) => ({ ...m, [key]: value }));
  }

  protected bad(code: IssueCode): boolean {
    return this.codes().has(code);
  }

  protected clear(): void {
    this.meta.set({ ...EMPTY_META });
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.i18n.t('mtg.file'), 'text/html;charset=utf-8');
  }
}
