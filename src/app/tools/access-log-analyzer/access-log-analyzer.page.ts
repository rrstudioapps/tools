// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_FILE_BYTES, compileFilter, consume, createStats, filterProblems, formatBytes, summarize, trimToLastNewline,
  type AgentKind, type Ranked, type Summary,
} from './access-log-analyzer';
import { ALG_DICTIONARIES } from './access-log-analyzer.i18n';
import { SHARE_SCHEMA } from './access-log-analyzer.share';

const CHUNK_BYTES = 4 * 1024 * 1024;
const BATCH_LINES = 20_000;
/** Oltre questa lunghezza il testo non viene rimesso nella casella (solo il nome del file). */
const MAX_TEXTAREA_CHARS = 300_000;

interface Row {
  key: string;
  count: number;
  share: string;
  kind?: AgentKind;
}

@Component({
  selector: 'app-access-log-analyzer',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './access-log-analyzer.page.html',
  styleUrl: './access-log-analyzer.page.scss',
})
export class AccessLogAnalyzerPage {
  protected readonly i18n = inject(I18nService);

  /** Testo del log che si sta analizzando (incollato o letto da file). */
  private readonly raw = signal('');
  protected readonly fileName = signal('');
  protected readonly fileSize = signal(0);
  protected readonly truncated = signal(false);
  protected readonly readBytes = signal(0);
  protected readonly boxText = computed(() => (this.raw().length > MAX_TEXTAREA_CHARS ? '' : this.raw()));

  protected readonly fStatus = signal('');
  protected readonly fIp = signal('');
  protected readonly fPath = signal('');
  protected readonly topN = signal(10);
  protected readonly topOptions = [10, 20, 50];

  protected readonly summary = signal<Summary | null>(null);
  protected readonly running = signal(false);
  protected readonly progress = signal(0);
  protected readonly badStatus = computed(() => filterProblems({ status: this.fStatus(), ip: '', path: '' }));
  protected readonly maxHour = computed(() => Math.max(1, ...(this.summary()?.hours ?? [0])));
  protected readonly hourRows = computed(() => (this.summary()?.hours ?? []).map((count, h) => ({ hour: String(h).padStart(2, '0'), count })));

  private token = 0;

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ status: this.fStatus(), ip: this.fIp(), path: this.fPath(), topN: this.topN() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['status'] === 'string') this.fStatus.set(s['status']);
    if (typeof s['ip'] === 'string') this.fIp.set(s['ip']);
    if (typeof s['path'] === 'string') this.fPath.set(s['path']);
    if (typeof s['topN'] === 'number' && this.topOptions.includes(s['topN'])) this.topN.set(s['topN']);
  }

  constructor() {
    this.i18n.register(ALG_DICTIONARIES);
  }

  protected readonly limitText = formatBytes(MAX_FILE_BYTES);
  protected size(n: number): string {
    return formatBytes(n, this.i18n.locale());
  }
  protected num(n: number): string {
    return n.toLocaleString(this.i18n.locale());
  }
  protected pct(n: number, total: number): string {
    return total > 0 ? `${((n / total) * 100).toLocaleString(this.i18n.locale(), { maximumFractionDigits: 1 })}%` : '0%';
  }

  /** Nome mostrato per le voci speciali degli user-agent (quelle che iniziano con «~»). */
  protected agentName(label: string): string {
    return label.startsWith('~') ? this.i18n.t('alg.ag.' + label.slice(1)) : label;
  }

  private rows(list: Ranked[], total: number): Row[] {
    return list.map((r) => ({ key: r.key, count: r.count, share: this.pct(r.count, total) }));
  }
  protected readonly urlRows = computed(() => { const s = this.summary(); return s ? this.rows(s.topUrls, s.matched) : []; });
  protected readonly ipRows = computed(() => { const s = this.summary(); return s ? this.rows(s.topIps, s.matched) : []; });
  protected readonly classRows = computed(() => { const s = this.summary(); return s ? this.rows(s.classes, s.matched) : []; });
  protected readonly methodRows = computed(() => { const s = this.summary(); return s ? this.rows(s.methods, s.matched) : []; });
  protected readonly statusRows = computed(() => {
    const s = this.summary();
    return s ? this.rows(s.statuses.map((r) => ({ key: String(r.key), count: r.count })), s.matched) : [];
  });
  protected readonly agentRows = computed<Row[]>(() => {
    const s = this.summary();
    return s ? s.agents.map((a) => ({ key: this.agentName(a.key), count: a.count, share: this.pct(a.count, s.matched), kind: a.kind })) : [];
  });

  protected readonly formatLabel = computed(() => {
    const s = this.summary();
    return s ? this.i18n.t('alg.fmt.' + s.format) : '';
  });

  /** Riepilogo in testo semplice, da copiare. */
  protected readonly reportText = computed(() => {
    const s = this.summary();
    if (!s) return '';
    const t = (k: string): string => this.i18n.t(k);
    const block = (title: string, rows: Row[]): string[] =>
      rows.length ? ['', title, ...rows.map((r) => `${r.key}\t${r.count}\t${r.share}`)] : [];
    return [
      t('alg.rep.title'),
      `${t('alg.sum.matched')}: ${s.matched} (${this.i18n.t('alg.sum.of', { n: s.matched, total: s.valid })})`,
      `${t('alg.sum.ips')}: ${s.uniqueIps}`,
      `${t('alg.sum.bytes')}: ${this.size(s.bytes)}`,
      `${t('alg.sum.bots')}: ${s.botRequests}`,
      `${t('alg.sum.invalid')}: ${s.invalid}`,
      ...block(t('alg.t.classes'), this.classRows()),
      ...block(t('alg.t.urls'), this.urlRows()),
      ...block(t('alg.t.ips'), this.ipRows()),
      ...block(t('alg.t.methods'), this.methodRows()),
      ...block(t('alg.t.agents'), this.agentRows()),
    ].join('\n');
  });

  protected onText(value: string): void {
    this.raw.set(value);
    this.fileName.set('');
    this.truncated.set(false);
  }

  /** Legge il file a blocchi (fino a MAX_FILE_BYTES) senza caricarlo tutto in un colpo. */
  protected async onFile(file: File): Promise<void> {
    const my = ++this.token;
    this.running.set(true);
    this.progress.set(0);
    const size = Math.min(file.size, MAX_FILE_BYTES);
    const decoder = new TextDecoder('utf-8');
    const parts: string[] = [];
    for (let off = 0; off < size; off += CHUNK_BYTES) {
      const buf = await file.slice(off, Math.min(off + CHUNK_BYTES, size)).arrayBuffer();
      if (my !== this.token) return;
      parts.push(decoder.decode(buf, { stream: true }));
      this.progress.set(Math.round((Math.min(off + CHUNK_BYTES, size) / size) * 50));
    }
    parts.push(decoder.decode());
    let text = parts.join('');
    const cut = file.size > MAX_FILE_BYTES;
    if (cut) text = trimToLastNewline(text);
    this.raw.set(text);
    this.fileName.set(file.name);
    this.fileSize.set(file.size);
    this.truncated.set(cut);
    this.readBytes.set(text.length === 0 ? 0 : new TextEncoder().encode(text).length);
    await this.analyze(my);
  }

  protected run(): Promise<void> {
    return this.analyze(++this.token);
  }

  protected applyFilters(): void {
    if (this.raw()) void this.run();
  }

  private async analyze(my: number): Promise<void> {
    const text = this.raw();
    if (text.trim() === '') {
      this.summary.set(null);
      this.running.set(false);
      return;
    }
    this.running.set(true);
    const stats = createStats();
    const test = compileFilter({ status: this.fStatus(), ip: this.fIp(), path: this.fPath() });
    let pos = 0;
    while (pos < text.length) {
      pos = consume(stats, text, pos, BATCH_LINES, test);
      if (my !== this.token) return;
      this.progress.set(Math.round((pos / text.length) * 100));
      await new Promise<void>((resolve) => setTimeout(resolve));
      if (my !== this.token) return;
    }
    this.summary.set(summarize(stats, this.topN()));
    this.running.set(false);
  }

  protected clear(): void {
    this.token++;
    this.raw.set('');
    this.fileName.set('');
    this.truncated.set(false);
    this.summary.set(null);
    this.running.set(false);
  }
}
