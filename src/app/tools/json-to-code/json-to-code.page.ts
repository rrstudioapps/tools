// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { DEFAULT_OPTIONS, LANGS, MAX_INPUT, jsonToCode, type Lang } from './json-to-code';
import { J2C_DICTIONARIES } from './json-to-code.i18n';
import { SHARE_SCHEMA } from './json-to-code.share';

const SAMPLE = `{
  "id": 42,
  "user-name": "ada",
  "active": true,
  "score": 9.5,
  "manager": null,
  "tags": ["admin", "dev"],
  "orders": [
    { "id": 1, "total": 9.5, "coupon": "SALE" },
    { "id": 2, "total": 20, "coupon": null, "note": "gift", "from": "web" }
  ]
}`;

const FILE_NAMES: Record<Lang, string> = {
  go: 'types.go',
  'python-dataclass': 'models.py',
  'python-typeddict': 'models.py',
  'java-record': 'Models.java',
  'java-class': 'Models.java',
  kotlin: 'Models.kt',
  csharp: 'Models.cs',
  rust: 'models.rs',
};

@Component({
  selector: 'app-json-to-code',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-to-code.page.html',
  styleUrl: './json-to-code.page.scss',
})
export class JsonToCodePage {
  protected readonly i18n = inject(I18nService);
  protected readonly langs = LANGS;

  protected readonly input = signal('');
  protected readonly lang = signal<Lang>(DEFAULT_OPTIONS.lang);
  protected readonly rootName = signal(DEFAULT_OPTIONS.rootName);
  protected readonly optional = signal(DEFAULT_OPTIONS.optional);

  protected readonly result = computed(() => {
    if (this.input().trim() === '') return null;
    return jsonToCode(this.input(), { lang: this.lang(), rootName: this.rootName(), optional: this.optional() });
  });
  protected readonly code = computed(() => {
    const r = this.result();
    return r?.ok ? r.code : '';
  });
  protected readonly error = computed(() => {
    const r = this.result();
    return r && !r.ok ? this.i18n.t('j2c.err.' + r.error, { max: this.fmt(MAX_INPUT) }) : '';
  });
  protected readonly errorDetail = computed(() => {
    const r = this.result();
    return r && !r.ok ? (r.detail ?? '') : '';
  });
  protected readonly declarations = computed(() => {
    const r = this.result();
    return r?.ok ? r.declarations : 0;
  });
  protected readonly size = computed(() => this.i18n.t('j2c.size', { n: this.fmt(this.input().length), max: this.fmt(MAX_INPUT) }));
  protected readonly fileName = computed(() => FILE_NAMES[this.lang()]);

  // Link di condivisione: solo le opzioni, nell'hash dell'URL (il JSON incollato non viaggia mai)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { lang: this.lang, rootName: this.rootName, optional: this.optional };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(J2C_DICTIONARIES);
  }

  /** Numero con separatore delle migliaia nella lingua corrente. */
  private fmt(n: number): string {
    return n.toLocaleString(this.i18n.lang() === 'it' ? 'it-IT' : 'en-US');
  }

  protected loadSample(): void {
    this.input.set(SAMPLE);
  }

  protected clear(): void {
    this.input.set('');
  }

  protected download(): void {
    if (this.code()) saveBytes(new TextEncoder().encode(this.code() + '\n'), this.fileName(), 'text/plain;charset=utf-8');
  }
}
