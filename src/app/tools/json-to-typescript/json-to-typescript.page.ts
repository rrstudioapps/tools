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
import { DEFAULT_OPTIONS, MAX_INPUT, jsonToTypescript, type Options } from './json-to-typescript';
import { J2T_DICTIONARIES } from './json-to-typescript.i18n';
import { SHARE_SCHEMA } from './json-to-typescript.share';

const SAMPLE = `{
  "id": 42,
  "user-name": "ada",
  "active": true,
  "manager": null,
  "tags": ["admin", "dev"],
  "orders": [
    { "id": 1, "total": 9.5, "coupon": "SALE" },
    { "id": 2, "total": 20, "coupon": null, "note": "gift" }
  ]
}`;

@Component({
  selector: 'app-json-to-typescript',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-to-typescript.page.html',
  styleUrl: './json-to-typescript.page.scss',
})
export class JsonToTypescriptPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;

  protected readonly input = signal('');
  protected readonly rootName = signal(DEFAULT_OPTIONS.rootName);
  protected readonly style = signal<Options['style']>(DEFAULT_OPTIONS.style);
  protected readonly objects = signal<Options['objects']>(DEFAULT_OPTIONS.objects);
  protected readonly optional = signal(DEFAULT_OPTIONS.optional);
  protected readonly readonly = signal(DEFAULT_OPTIONS.readonly);
  protected readonly exported = signal(DEFAULT_OPTIONS.exported);
  protected readonly nullable = signal(DEFAULT_OPTIONS.nullable);

  protected readonly styles = computed<SegmentOption<Options['style']>[]>(() => [
    { value: 'interface', label: 'interface' },
    { value: 'type', label: 'type' },
  ]);
  protected readonly objectModes = computed<SegmentOption<Options['objects']>[]>(() => [
    { value: 'merge', label: this.i18n.t('j2t.objects.merge') },
    { value: 'union', label: this.i18n.t('j2t.objects.union') },
  ]);

  protected readonly result = computed(() => {
    if (this.input().trim() === '') return null;
    return jsonToTypescript(this.input(), {
      rootName: this.rootName(), style: this.style(), objects: this.objects(), optional: this.optional(),
      readonly: this.readonly(), exported: this.exported(), nullable: this.nullable(),
    });
  });
  protected readonly code = computed(() => {
    const r = this.result();
    return r?.ok ? r.code : '';
  });
  protected readonly error = computed(() => {
    const r = this.result();
    if (!r || r.ok) return '';
    return this.i18n.t('j2t.err.' + r.error, { max: this.fmt(MAX_INPUT) });
  });
  protected readonly errorDetail = computed(() => {
    const r = this.result();
    return r && !r.ok ? (r.detail ?? '') : '';
  });
  protected readonly declarations = computed(() => {
    const r = this.result();
    return r?.ok ? r.declarations : 0;
  });
  protected readonly size = computed(() => this.i18n.t('j2t.size', { n: this.fmt(this.input().length), max: this.fmt(MAX_INPUT) }));

  // Link di condivisione: solo le opzioni, nell'hash dell'URL (il JSON incollato non viaggia mai)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    rootName: this.rootName, style: this.style, objects: this.objects, optional: this.optional, readonly: this.readonly,
    exported: this.exported, nullable: this.nullable,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(J2T_DICTIONARIES);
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
    if (this.code()) saveBytes(new TextEncoder().encode(this.code() + '\n'), 'types.ts', 'text/plain;charset=utf-8');
  }
}
