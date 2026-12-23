// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { methodCacheKey, searchAll, statusCacheKey } from './http-reference';
import { HTR_DICTIONARIES } from './http-reference.i18n';
import { SHARE_SCHEMA } from './http-reference.share';

@Component({
  selector: 'app-http-reference',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './http-reference.page.html',
  styleUrl: './http-reference.page.scss',
})
export class HttpReferencePage {
  protected readonly i18n = inject(I18nService);

  protected readonly q = signal('');
  protected readonly lang = this.i18n.lang;
  protected readonly results = computed(() => searchAll(this.q()));
  protected readonly count = computed(() => {
    const r = this.results();
    return this.i18n.t('htr.count', { s: r.status.length, m: r.mime.length, h: r.headers.length, k: r.methods.length });
  });

  protected readonly statusCacheKey = statusCacheKey;
  protected readonly methodCacheKey = methodCacheKey;

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { q: this.q };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(HTR_DICTIONARIES);
  }
}
