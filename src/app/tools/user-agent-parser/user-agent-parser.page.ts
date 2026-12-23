// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './user-agent-parser.share';
import { UAP_DICTIONARIES } from './user-agent-parser.i18n';
import { MAX_LINES, analyzeLines, countBy, formatPct, label, rowsToTsv, type CountDimension, type DeviceType } from './user-agent-parser';

@Component({
  selector: 'app-user-agent-parser',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-agent-parser.page.html',
  styleUrl: './user-agent-parser.page.scss',
})
export class UserAgentParserPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxLines = MAX_LINES;

  protected readonly text = signal('');
  protected readonly dim = signal<CountDimension>('browser');
  protected readonly versions = signal(false);
  /** UA del browser in uso e punti di contatto, letti solo qui sul dispositivo quando si preme "Usa il mio". */
  private readonly mine = signal<{ ua: string; touch: number } | null>(null);

  protected readonly dims = computed<SegmentOption<CountDimension>[]>(() => [
    { value: 'browser', label: this.i18n.t('uap.dim.browser') },
    { value: 'os', label: this.i18n.t('uap.dim.os') },
    { value: 'device', label: this.i18n.t('uap.dim.device') },
    { value: 'bot', label: this.i18n.t('uap.dim.bot') },
  ]);

  protected readonly analysis = computed(() => {
    const mine = this.mine();
    return analyzeLines(this.text(), (ua) => ({ touchPoints: mine && mine.ua === ua ? mine.touch : 0 }));
  });
  protected readonly rows = computed(() => this.analysis().rows);
  /** Con una sola riga si mostra il dettaglio, con più righe la tabella e i conteggi. */
  protected readonly single = computed(() => (this.rows().length === 1 ? this.rows()[0] : null));
  protected readonly counts = computed(() => countBy(this.rows(), this.dim(), this.versions()));
  protected readonly tsv = computed(() => {
    const head = ['#', ...['uap.browser', 'uap.engine', 'uap.os', 'uap.deviceType', 'uap.bot', 'uap.input'].map((k) => this.i18n.t(k))];
    return rowsToTsv(this.rows(), head, (d) => this.device(d));
  });
  protected readonly summary = computed(() => {
    const b = this.rows().filter((r) => r.parsed.bot).length;
    return this.i18n.t('uap.summary', { n: this.rows().length, bots: b });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => snapshotShare({ dim: this.dim, versions: this.versions });
  protected restoreShared(data: ShareData): void {
    applyShare(data, { dim: this.dim, versions: this.versions });
  }

  constructor() {
    this.i18n.register(UAP_DICTIONARIES);
  }

  protected useMine(): void {
    if (typeof navigator === 'undefined') return;
    this.mine.set({ ua: navigator.userAgent.trim(), touch: navigator.maxTouchPoints ?? 0 });
    this.text.set(navigator.userAgent);
  }

  protected clear(): void {
    this.text.set('');
    this.mine.set(null);
  }

  protected name(v: { name: string; version: string } | null): string {
    return v ? label(v) : this.i18n.t('uap.unknown');
  }

  protected countName(n: string): string {
    if (n === '') return this.i18n.t('uap.unknown');
    return n === 'desktop' || n === 'mobile' || n === 'tablet' || n === 'bot' || n === 'tv' || n === 'console' || n === 'unknown' ? this.device(n) : n;
  }

  protected pct(n: number): string {
    return formatPct(n, this.i18n.lang());
  }

  protected device(d: DeviceType): string {
    return this.i18n.t('uap.device.' + d);
  }
}
