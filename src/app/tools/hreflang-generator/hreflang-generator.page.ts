// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_INPUT, MAX_ISSUES, MAX_SITEMAP, checkSitemap, htmlTags, linkHeader, parseEntries, sitemapXml, type Issue,
} from './hreflang-generator';
import { HRL_DICTIONARIES } from './hreflang-generator.i18n';
import { SHARE_SCHEMA } from './hreflang-generator.share';

type Mode = 'generate' | 'check';
type Format = 'html' | 'header' | 'sitemap';

@Component({
  selector: 'app-hreflang-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hreflang-generator.page.html',
  styleUrl: './hreflang-generator.page.scss',
})
export class HreflangGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;

  protected readonly mode = signal<Mode>('generate');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'generate', label: this.i18n.t('hrl.mode.generate') },
    { value: 'check', label: this.i18n.t('hrl.mode.check') },
  ]);
  protected readonly format = signal<Format>('html');
  protected readonly formats = computed<SegmentOption<Format>[]>(() => [
    { value: 'html', label: this.i18n.t('hrl.format.html') },
    { value: 'header', label: this.i18n.t('hrl.format.header') },
    { value: 'sitemap', label: 'Sitemap XML' },
  ]);

  protected readonly text = signal('');
  protected readonly xml = signal('');

  private readonly parsed = computed(() => parseEntries(this.text()));
  protected readonly entries = computed(() => this.parsed().entries);
  protected readonly issues = computed(() => this.parsed().issues.slice(0, MAX_ISSUES));
  protected readonly hiddenIssues = computed(() => Math.max(0, this.parsed().issues.length - MAX_ISSUES));
  protected readonly hasErrors = computed(() => this.parsed().issues.some((i) => i.level === 'error'));
  protected readonly output = computed(() => {
    const e = this.entries();
    const f = this.format();
    return f === 'html' ? htmlTags(e) : f === 'header' ? linkHeader(e) : sitemapXml(e);
  });

  protected readonly report = computed(() => (this.xml().trim() ? checkSitemap(this.xml()) : null));
  protected readonly reportIssues = computed(() => this.report()?.issues.slice(0, MAX_ISSUES) ?? []);
  protected readonly hiddenReport = computed(() => Math.max(0, (this.report()?.issues.length ?? 0) - MAX_ISSUES));
  protected readonly reportError = computed(() => this.report()?.issues.some((i) => i.level === 'error') ?? false);

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, text: this.text, format: this.format };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(HRL_DICTIONARIES);
  }

  protected issueText(i: Issue): string {
    return this.i18n.t('hrl.issue.' + i.code, { v: i.value, x: i.extra });
  }

  protected example(): void {
    this.text.set('it https://example.com/it/\nen https://example.com/en/\nen-GB https://example.com/en-gb/\nx-default https://example.com/');
  }

  protected async loadFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    // un carattere in più del limite basta a far comparire l'errore senza leggere file enormi
    this.xml.set(await file.slice(0, MAX_SITEMAP + 1).text());
  }

  protected clear(): void {
    if (this.mode() === 'generate') this.text.set('');
    else this.xml.set('');
  }

  protected download(): void {
    const f = this.format();
    const [name, type] = f === 'sitemap' ? ['sitemap.xml', 'application/xml'] : f === 'html' ? ['hreflang.html', 'text/html'] : ['hreflang-header.txt', 'text/plain'];
    saveBytes(new TextEncoder().encode(this.output()), name, `${type};charset=utf-8`);
  }
}
