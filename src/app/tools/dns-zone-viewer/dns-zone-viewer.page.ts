// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { DZV_DICTIONARIES } from './dns-zone-viewer.i18n';
import { SHARE_SCHEMA } from './dns-zone-viewer.share';
import {
  MAX_BYTES, SAMPLE_ZONE, groupByType, parseZone, zoneToCsv, zoneToJson, type Issue, type ZoneRecord,
} from './dns-zone-viewer';

/** Righe mostrate in tabella: oltre, il browser rallenta (CSV e JSON le contengono tutte). */
const MAX_ROWS = 1000;

@Component({
  selector: 'app-dns-zone-viewer',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dns-zone-viewer.page.html',
  styleUrl: './dns-zone-viewer.page.scss',
})
export class DnsZoneViewerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxRows = MAX_ROWS;

  protected readonly text = signal('');
  protected readonly origin = signal('');
  protected readonly type = signal('');
  protected readonly search = signal('');
  protected readonly fileError = signal(false);

  protected readonly zone = computed(() => (this.text().trim() ? parseZone(this.text(), this.origin()) : null));
  protected readonly types = computed(() => groupByType(this.zone()?.records ?? []).map((g) => ({ type: g.type, n: g.records.length })));
  private readonly filtered = computed<ZoneRecord[]>(() => {
    const records = this.zone()?.records ?? [];
    const type = this.types().some((t) => t.type === this.type()) ? this.type() : '';
    const needle = this.search().trim().toLowerCase();
    return records.filter((r) => (!type || r.type === type) && (!needle || `${r.name} ${r.data}`.toLowerCase().includes(needle)));
  });
  protected readonly shown = computed(() => this.filtered().length);
  protected readonly groups = computed(() => groupByType(this.filtered().slice(0, MAX_ROWS)));
  protected readonly errors = computed(() => this.zone()?.issues.filter((i) => i.level === 'error').length ?? 0);
  protected readonly warnings = computed(() => this.zone()?.issues.filter((i) => i.level === 'warn').length ?? 0);
  protected readonly csv = computed(() => zoneToCsv(this.zone()?.records ?? []));

  protected issueText(i: Issue): string {
    const message = this.i18n.t('dzv.i.' + i.code, i.params);
    return i.line === undefined ? message : `${this.i18n.t('dzv.line', { n: i.line })}: ${message}`;
  }

  protected async open(file: File): Promise<void> {
    this.fileError.set(false);
    if (file.size > MAX_BYTES) {
      this.fileError.set(true);
      return;
    }
    try {
      this.text.set(await file.text());
    } catch {
      this.fileError.set(true);
    }
  }

  protected setText(value: string): void {
    this.fileError.set(false);
    this.text.set(value);
  }

  protected loadSample(): void {
    this.setText(SAMPLE_ZONE);
    this.origin.set('');
  }

  protected clear(): void {
    this.setText('');
    this.origin.set('');
    this.type.set('');
    this.search.set('');
  }

  protected download(kind: 'csv' | 'json'): void {
    const records = this.zone()?.records ?? [];
    const content = kind === 'csv' ? this.csv() : zoneToJson(records);
    const name = this.i18n.lang() === 'it' ? 'zona-dns' : 'dns-zone';
    saveBytes(new TextEncoder().encode(content), `${name}.${kind}`, kind === 'csv' ? 'text/csv' : 'application/json');
  }

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { origin: this.origin, text: this.text };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(DZV_DICTIONARIES);
  }
}
