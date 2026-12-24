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
import { CODES, MAX_INPUT, buildRules, formatRules, type Code, type Issue, type Target } from './redirect-generator';
import { RDG_DICTIONARIES } from './redirect-generator.i18n';
import { SHARE_SCHEMA } from './redirect-generator.share';

const MAX_SHOWN = 100;
const FILES: Record<Target, string> = { apache: 'htaccess.txt', nginx: 'redirects.conf', cloudflare: '_redirects', netlify: '_redirects' };

@Component({
  selector: 'app-redirect-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './redirect-generator.page.html',
  styleUrl: './redirect-generator.page.scss',
})
export class RedirectGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;
  protected readonly codes = CODES;

  protected readonly text = signal('');
  protected readonly target = signal<Target>('apache');
  protected readonly targets: SegmentOption<Target>[] = [
    { value: 'apache', label: 'Apache' },
    { value: 'nginx', label: 'nginx' },
    { value: 'cloudflare', label: 'Cloudflare' },
    { value: 'netlify', label: 'Netlify' },
  ];
  protected readonly code = signal<Code>(301);
  protected readonly site = signal('');
  protected readonly flatten = signal(true);

  private readonly result = computed(() => buildRules(this.text(), { code: this.code(), site: this.site(), flatten: this.flatten() }));
  private readonly formatted = computed(() => formatRules(this.result().rules, this.target()));
  protected readonly output = computed(() => this.formatted().text);
  protected readonly count = computed(() => this.result().rules.length);
  private readonly allIssues = computed(() => [...this.result().issues, ...this.formatted().issues]);
  protected readonly issues = computed(() => this.allIssues().slice(0, MAX_SHOWN));
  protected readonly hiddenIssues = computed(() => Math.max(0, this.allIssues().length - MAX_SHOWN));
  protected readonly hasErrors = computed(() => this.allIssues().some((i) => i.level === 'error'));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { text: this.text, target: this.target, code: this.code, site: this.site, flatten: this.flatten };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(RDG_DICTIONARIES);
  }

  protected issueText(i: Issue): string {
    return this.i18n.t('rdg.issue.' + i.code, { v: i.value, x: i.extra });
  }

  protected setCode(value: string): void {
    this.code.set(CODES.find((c) => String(c) === value) ?? 301);
  }

  protected example(): void {
    this.text.set('/chi-siamo.html /chi-siamo\n/vecchio-blog /blog\n/blog /notizie\n/offerta /promo 302');
  }

  protected clear(): void {
    this.text.set('');
    this.site.set('');
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), FILES[this.target()], 'text/plain;charset=utf-8');
  }
}
