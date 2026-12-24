// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText, parseCsv } from '../csv-json-converter/convert-io';
import {
  EXTENSIONS, MAX_CSV, MAX_PRINT, MAX_ROWS, MAX_TEMPLATE, SEPARATORS,
  fileNames, joinDocuments, merge, parseTemplate, toTable, unknownFields,
  type Extension, type Node, type Separator,
} from './mail-merge';
import { MMG_DICTIONARIES } from './mail-merge.i18n';
import { SHARE_SCHEMA } from './mail-merge.share';

@Component({
  selector: 'app-mail-merge',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mail-merge.page.html',
  styleUrl: './mail-merge.page.scss',
})
export class MailMergePage {
  protected readonly i18n = inject(I18nService);

  protected readonly template = signal('');
  protected readonly csvText = signal('');
  protected readonly namePattern = signal('');
  protected readonly ext = signal<Extension>('txt');
  protected readonly separator = signal<Separator>('rule');
  private readonly data = signal<string[][]>([]);
  private readonly shownRow = signal(0);
  protected readonly failure = signal('');
  private alive = true;
  private csvRun = 0;

  protected readonly extensions = EXTENSIONS;
  protected readonly separators = SEPARATORS;
  protected readonly maxPrint = MAX_PRINT;
  protected readonly maxRows = MAX_ROWS;

  protected readonly extOptions: SegmentOption<Extension>[] = EXTENSIONS.map((value) => ({ value, label: '.' + value }));

  protected readonly csvTooLong = computed(() => this.csvText().length > MAX_CSV);
  private readonly table = computed(() => toTable(this.data(), this.i18n.t('mmg.column')));
  protected readonly headers = computed(() => this.table().headers);
  protected readonly total = computed(() => this.table().rows.length);
  protected readonly dropped = computed(() => this.table().dropped);
  private readonly parsed = computed(() => parseTemplate(this.template().slice(0, MAX_TEMPLATE)));
  protected readonly templateError = computed(() => {
    if (this.template().length > MAX_TEMPLATE) return this.i18n.t('mmg.err.templateTooLong');
    const p = this.parsed();
    return p.ok ? '' : this.i18n.t('mmg.err.' + p.error.code, { line: p.error.line });
  });
  private readonly nodes = computed<Node[]>(() => {
    const p = this.parsed();
    return !this.templateError() && p.ok ? p.nodes : [];
  });
  protected readonly unknown = computed(() => (this.headers().length ? unknownFields(this.nodes(), this.headers()).join(', ') : ''));
  private readonly merged = computed(() => (this.nodes().length ? merge(this.nodes(), this.table().rows, this.i18n.lang(), this.ext()) : []));
  protected readonly tooBig = computed(() => this.merged() === null);
  protected readonly documents = computed(() => this.merged() ?? []);

  protected readonly current = computed(() => Math.min(this.shownRow(), Math.max(0, this.documents().length - 1)));
  protected readonly shown = computed(() => this.documents()[this.current()] ?? '');
  private readonly names = computed(() => {
    const p = parseTemplate(this.namePattern());
    const rows = this.documents().length ? this.table().rows : [];
    return fileNames(p.ok ? p.nodes : [], rows, this.i18n.lang(), this.ext(), this.i18n.lang() === 'it' ? 'documento' : 'document');
  });
  protected readonly shownName = computed(() => this.names()[this.current()] ?? '');
  protected readonly badName = computed(() => !parseTemplate(this.namePattern()).ok);
  protected readonly joined = computed(() => joinDocuments(this.documents(), this.separator()));
  protected readonly printable = computed(() => (this.documents().length <= MAX_PRINT ? this.documents() : []));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    template: this.template(),
    name: this.namePattern(),
    ext: this.ext(),
    separator: this.separator(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['template'] === 'string') this.template.set(s['template']);
    if (typeof s['name'] === 'string') this.namePattern.set(s['name']);
    if (s['ext'] === 'txt' || s['ext'] === 'md' || s['ext'] === 'html') this.ext.set(s['ext']);
    if (s['separator'] === 'blank' || s['separator'] === 'rule' || s['separator'] === 'page') this.separator.set(s['separator']);
  }

  constructor() {
    this.i18n.register(MMG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => (this.alive = false));
  }

  protected setCsv(text: string): void {
    this.csvText.set(text);
    this.failure.set('');
    this.shownRow.set(0);
    const run = ++this.csvRun;
    if (text.length > MAX_CSV || text.trim() === '') {
      this.data.set([]);
      return;
    }
    void parseCsv(text, 'auto').then(({ rows }) => {
      if (this.alive && run === this.csvRun) this.data.set(rows);
    });
  }

  protected async openFile(file: File): Promise<void> {
    if (file.size > MAX_CSV) {
      this.failure.set(this.i18n.t('mmg.err.csvTooLong'));
      return;
    }
    const text = decodeText(await file.arrayBuffer());
    if (this.alive) this.setCsv(text);
  }

  protected setSeparator(value: string): void {
    this.separator.set(value as Separator);
  }

  protected move(step: number): void {
    this.shownRow.set(Math.max(0, this.current() + step));
  }

  protected example(): void {
    this.template.set(this.i18n.t('mmg.example.template'));
    this.namePattern.set(this.i18n.t('mmg.example.name'));
    this.setCsv(this.i18n.t('mmg.example.csv'));
  }

  protected clear(): void {
    this.template.set('');
    this.namePattern.set('');
    this.setCsv('');
  }

  protected async downloadZip(): Promise<void> {
    const documents = this.documents();
    const names = this.names();
    if (!documents.length) return;
    this.failure.set('');
    try {
      const { zipSync, strToU8 } = await import('fflate');
      const files = Object.fromEntries(documents.map((d, i) => [names[i], strToU8(d)]));
      if (this.alive) saveBytes(zipSync(files), this.i18n.lang() === 'it' ? 'documenti.zip' : 'documents.zip', 'application/zip');
    } catch {
      this.failure.set(this.i18n.t('mmg.err.zip'));
    }
  }

  protected downloadText(): void {
    if (!this.documents().length) return;
    const name = `${this.i18n.lang() === 'it' ? 'documenti' : 'documents'}.${this.ext()}`;
    saveBytes(new TextEncoder().encode(this.joined()), name, 'text/plain;charset=utf-8');
  }

  protected print(): void {
    window.print();
  }
}
