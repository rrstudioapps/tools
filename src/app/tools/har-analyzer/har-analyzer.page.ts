// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes, safeFileName } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './har-analyzer.share';
import { HAR_DICTIONARIES } from './har-analyzer.i18n';
import {
  HarError, MAX_HAR_BYTES, PHASES, RESOURCE_TYPES, filterRequests, parseHar, sanitizeHar, sortRequests, waterfallBar,
  type Group, type HarData, type HarRequest, type ResourceType, type SortKey,
} from './har-analyzer';

const PAGE_SIZE = 200;
const DOMAIN_ROWS = 15;
/** Oltre questa misura il testo non si mostra nel riquadro (rallenterebbe il browser). */
const MAX_BOX_CHARS = 300_000;

@Component({
  selector: 'app-har-analyzer',
  imports: [ShareLink, PrivacyNote, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './har-analyzer.page.html',
  styleUrl: './har-analyzer.page.scss',
})
export class HarAnalyzerPage {
  protected readonly i18n = inject(I18nService);

  private readonly raw = signal('');
  private readonly fileName = signal('');
  protected readonly boxText = computed(() => (this.raw().length > MAX_BOX_CHARS ? '' : this.raw()));
  protected readonly loadedName = this.fileName.asReadonly();
  protected readonly data = signal<HarData | null>(null);
  protected readonly error = signal('');
  protected readonly removed = signal<number | null>(null);
  private token = 0;

  protected readonly phases = PHASES;
  protected readonly types = RESOURCE_TYPES;
  protected readonly sorts: readonly SortKey[] = ['start', 'time', 'size'];
  protected readonly query = signal('');
  protected readonly type = signal<ResourceType | 'all'>('all');
  protected readonly errorsOnly = signal(false);
  protected readonly sort = signal<SortKey>('start');
  protected readonly open = signal<number | null>(null);

  protected readonly matching = computed(() => {
    const d = this.data();
    if (!d) return [];
    return sortRequests(filterRequests(d.requests, { text: this.query(), type: this.type(), errorsOnly: this.errorsOnly() }), this.sort());
  });
  /** Torna alla prima pagina quando cambia l'elenco filtrato. */
  private readonly limit = linkedSignal({ source: this.matching, computation: () => PAGE_SIZE });
  protected readonly rows = computed(() => {
    const duration = this.data()?.summary.duration ?? 0;
    return this.matching()
      .slice(0, this.limit())
      .map((r) => ({ r, bar: waterfallBar(r, duration) }));
  });
  protected readonly hidden = computed(() => this.matching().length - this.rows().length);
  protected readonly domains = computed(() => this.data()?.summary.byDomain.slice(0, DOMAIN_ROWS) ?? []);
  protected readonly moreDomains = computed(() => (this.data()?.summary.byDomain.length ?? 0) - this.domains().length);

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shareFields = { sort: this.sort, type: this.type, errors: this.errorsOnly };
  protected readonly shareState = (): ShareData => snapshotShare(this.shareFields);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shareFields);
  }

  constructor() {
    this.i18n.register(HAR_DICTIONARIES);
  }

  protected onText(value: string): void {
    this.token++;
    this.fileName.set('');
    this.analyze(value);
  }

  protected async onFile(file: File): Promise<void> {
    const my = ++this.token;
    this.reset();
    if (file.size > MAX_HAR_BYTES) {
      this.error.set('tooBig');
      return;
    }
    try {
      const text = await file.text();
      if (my !== this.token) return;
      this.fileName.set(file.name);
      this.analyze(text);
    } catch {
      if (my === this.token) this.error.set('read');
    }
  }

  private analyze(text: string): void {
    this.raw.set(text);
    this.error.set('');
    this.removed.set(null);
    this.open.set(null);
    this.data.set(null);
    if (text.trim() === '') return;
    try {
      // il limite vale anche per il testo incollato
      if (text.length > MAX_HAR_BYTES) throw new HarError('tooBig');
      this.data.set(parseHar(text));
    } catch (e) {
      this.error.set(e instanceof HarError ? e.code : 'format');
    }
  }

  private reset(): void {
    this.raw.set('');
    this.fileName.set('');
    this.data.set(null);
    this.error.set('');
    this.removed.set(null);
    this.open.set(null);
  }

  protected clear(): void {
    this.token++;
    this.reset();
    this.query.set('');
    this.type.set('all');
    this.errorsOnly.set(false);
  }

  protected download(): void {
    if (!this.data()) return;
    const clean = sanitizeHar(this.raw());
    const base = this.fileName().replace(/\.(har|json)$/i, '');
    const suffix = this.i18n.lang() === 'it' ? 'ripulito' : 'cleaned';
    saveBytes(new TextEncoder().encode(clean.text), safeFileName(`${base || 'requests'}-${suffix}.har`, 'requests.har'), 'application/json');
    this.removed.set(clean.removed);
  }

  protected showMore(): void {
    this.limit.update((n) => n + PAGE_SIZE);
  }

  protected toggle(index: number): void {
    this.open.update((v) => (v === index ? null : index));
  }

  protected size(n: number): string {
    const units = ['B', 'kB', 'MB', 'GB'];
    let value = n;
    let u = 0;
    while (value >= 1000 && u < units.length - 1) {
      value /= 1000;
      u++;
    }
    return `${value.toLocaleString(this.i18n.locale(), { maximumFractionDigits: u === 0 ? 0 : 1 })} ${units[u]}`;
  }

  protected ms(n: number): string {
    const locale = this.i18n.locale();
    return n >= 1000
      ? `${(n / 1000).toLocaleString(locale, { maximumFractionDigits: 2 })} s`
      : `${n.toLocaleString(locale, { maximumFractionDigits: 0 })} ms`;
  }

  protected status(r: HarRequest): string {
    return r.status === 0 ? this.i18n.t('har.noResponse') : String(r.status);
  }

  /** Quota del gruppo sul peso trasferito, per la barretta accanto ai totali. */
  protected share(g: Group): number {
    const total = this.data()?.summary.transferred ?? 0;
    return total > 0 ? (g.transferred / total) * 100 : 0;
  }
}
