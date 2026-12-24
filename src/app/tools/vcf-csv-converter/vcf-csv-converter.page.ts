// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { parseCsv, unparseCsv } from '../csv-json-converter/convert-io';
import {
  MAX_CONTACTS, MAX_FILE_BYTES, TARGETS, autoMap, contactsFromRows, displayName, looksLikeVcard, mergeDuplicates, normalizeEncoding, parseVcards,
  toCsvRows, toVcard, type Mapping, type ReadResult, type Target,
} from './vcf-csv-converter';
import { V2C_DICTIONARIES } from './vcf-csv-converter.i18n';
import { DELIMITERS, SHARE_SCHEMA, STYLES, VERSIONS } from './vcf-csv-converter.share';

const PREVIEW_ROWS = 50;

interface Source {
  kind: 'vcf' | 'csv';
  name: string;
  /** vCard: contatti già letti. */
  cards: ReadResult | null;
  headers: string[];
  rows: string[][];
}

@Component({
  selector: 'app-vcf-csv-converter',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vcf-csv-converter.page.html',
  styleUrl: './vcf-csv-converter.page.scss',
})
export class VcfCsvConverterPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly source = signal<Source | null>(null);
  protected readonly mapping = signal<Mapping[]>([]);
  protected readonly style = signal<(typeof STYLES)[number]>('google');
  protected readonly version = signal<(typeof VERSIONS)[number]>('3.0');
  protected readonly delimiter = signal<(typeof DELIMITERS)[number]>(',');
  protected readonly merge = signal(false);
  protected readonly neutralize = signal(true);
  protected readonly monthFirst = signal(false);
  protected readonly errorKey = signal('');
  private loadId = 0;

  protected readonly delimiters = DELIMITERS;
  protected readonly targets = TARGETS;
  protected readonly maxContacts = MAX_CONTACTS;
  protected readonly versions: SegmentOption<(typeof VERSIONS)[number]>[] = VERSIONS.map((v) => ({ value: v, label: v }));
  protected readonly styles: SegmentOption<(typeof STYLES)[number]>[] = [
    { value: 'google', label: 'Google' },
    { value: 'outlook', label: 'Outlook' },
  ];

  private readonly read = computed<ReadResult | null>(() => {
    const s = this.source();
    if (!s) return null;
    return s.cards ?? contactsFromRows(s.rows, this.mapping(), this.monthFirst());
  });
  private readonly deduped = computed(() => mergeDuplicates(this.read()?.contacts ?? []));
  protected readonly duplicates = computed(() => this.deduped().removed);
  protected readonly contacts = computed(() => (this.merge() ? this.deduped().contacts : (this.read()?.contacts ?? [])));
  protected readonly photos = computed(() => this.read()?.photos ?? 0);
  protected readonly truncated = computed(() => this.read()?.truncated ?? false);
  private readonly csv = computed(() => (this.source()?.kind === 'vcf' ? toCsvRows(this.contacts(), this.style(), this.neutralize()) : null));
  protected readonly lost = computed(() => this.csv()?.lost ?? 0);

  protected readonly preview = computed(() =>
    this.contacts()
      .slice(0, PREVIEW_ROWS)
      .map((c) => ({
        name: displayName(c),
        phones: c.phones.map((p) => p.value).join(', '),
        emails: c.emails.map((e) => e.value).join(', '),
        org: c.org,
      })),
  );
  protected readonly hidden = computed(() => Math.max(0, this.contacts().length - PREVIEW_ROWS));
  protected readonly columns = computed(() => {
    const s = this.source();
    const m = this.mapping();
    if (s?.kind !== 'csv') return [];
    return s.headers.map((header, i) => ({
      header: header || `#${i + 1}`,
      sample: s.rows.find((r) => r[i])?.[i] ?? '',
      target: m[i]?.target ?? '',
    }));
  });
  protected readonly mapped = computed(() => this.mapping().filter((m) => m.target).length);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    style: this.style(),
    version: this.version(),
    delimiter: this.delimiter(),
    merge: this.merge(),
    neutralize: this.neutralize(),
  });

  constructor() {
    this.i18n.register(V2C_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const style = STYLES.find((x) => x === data['style']);
    if (style) this.style.set(style);
    const version = VERSIONS.find((x) => x === data['version']);
    if (version) this.version.set(version);
    const delimiter = DELIMITERS.find((x) => x === data['delimiter']);
    if (delimiter) this.delimiter.set(delimiter);
    if (typeof data['merge'] === 'boolean') this.merge.set(data['merge']);
    if (typeof data['neutralize'] === 'boolean') this.neutralize.set(data['neutralize']);
  }

  protected targetLabel(t: Target): string {
    if (!t) return this.i18n.t('v2c.t.ignore');
    const [kind, type, part] = t.split('.');
    if (!type) return this.i18n.t('v2c.t.' + kind);
    const place = type === 'auto' ? this.i18n.t('v2c.type.auto') : this.i18n.t('v2c.type.' + type);
    const what = part ? this.i18n.t('v2c.part.' + part) : this.i18n.t('v2c.t.' + kind);
    return `${what} (${place})`;
  }

  /** Le colonne numerate con tipo «dall'etichetta» non stanno nell'elenco comune: si aggiungono alla loro tendina. */
  protected isExtra(t: Target): boolean {
    return t.includes('.auto');
  }

  protected setTarget(index: number, value: string): void {
    const target = value as Target;
    this.mapping.update((list) => list.map((m, i) => (i === index ? { ...m, target, slot: target.startsWith('adr.') ? m.slot : '' } : m)));
  }

  protected async loadFile(file: File): Promise<void> {
    const id = ++this.loadId;
    if (file.size > MAX_FILE_BYTES) {
      this.fail('tooBig');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id === this.loadId) await this.open(bytes, file.name, id);
    } catch {
      if (id === this.loadId) this.fail('read');
    }
  }

  protected openPasted(): void {
    const bytes = new TextEncoder().encode(this.input());
    const id = ++this.loadId;
    if (bytes.length > MAX_FILE_BYTES) this.fail('tooBig');
    else void this.open(bytes, '', id).catch(() => this.fail('read'));
  }

  protected clear(): void {
    this.loadId++;
    this.input.set('');
    this.source.set(null);
    this.mapping.set([]);
    this.errorKey.set('');
  }

  private fail(code: string): void {
    this.source.set(null);
    this.errorKey.set('v2c.err.' + code);
  }

  private async open(bytes: Uint8Array, name: string, id: number): Promise<void> {
    if (looksLikeVcard(bytes)) {
      const cards = parseVcards(bytes);
      if (cards.contacts.length === 0) return this.fail('noContacts');
      this.mapping.set([]);
      this.source.set({ kind: 'vcf', name, cards, headers: [], rows: [] });
    } else {
      const clean = normalizeEncoding(bytes);
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(clean);
      } catch {
        text = new TextDecoder('windows-1252').decode(clean);
      }
      const { rows } = await parseCsv(text, 'auto');
      if (id !== this.loadId) return;
      if (rows.length < 2) return this.fail('noContacts');
      const [headers, ...body] = rows;
      const mapping = autoMap(headers);
      // Outlook in inglese scrive le date col mese per primo
      this.monthFirst.set(headers.includes('E-mail Address'));
      this.mapping.set(mapping);
      this.source.set({ kind: 'csv', name, cards: null, headers, rows: body });
    }
    this.errorKey.set('');
  }

  protected async download(): Promise<void> {
    const s = this.source();
    if (!s || this.contacts().length === 0) return;
    const base = safeFileName(s.name.replace(/\.[^.]*$/, ''), this.i18n.t('v2c.fileName'));
    if (s.kind === 'csv') {
      saveBytes(new TextEncoder().encode(toVcard(this.contacts(), this.version())), `${base}.vcf`, 'text/vcard;charset=utf-8');
      return;
    }
    const text = await unparseCsv(this.csv()!.rows, this.delimiter(), false);
    // il segno iniziale (BOM) serve a Excel per riconoscere UTF-8
    saveBytes(new TextEncoder().encode('\ufeff' + text), `${base}.csv`, 'text/csv;charset=utf-8');
  }
}
