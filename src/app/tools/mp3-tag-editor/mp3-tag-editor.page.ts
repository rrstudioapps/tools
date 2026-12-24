// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { GENRES } from './genres';
import {
  FIELDS, MAX_COVER, MAX_FILE, MAX_FILES, MAX_TOTAL, Mp3Error, fileName, imageType, readMp3, uniqueNames, writeMp3,
  type Edit, type Field, type Mp3, type OutputVersion, type Picture, type V1Mode, type Written,
} from './mp3-tag-editor';
import { M3T_DICTIONARIES } from './mp3-tag-editor.i18n';
import { SHARE_SCHEMA } from './mp3-tag-editor.share';

interface Item extends Edit {
  id: number;
  name: string;
  size: number;
  mp3: Mp3;
}

@Component({
  selector: 'app-mp3-tag-editor',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mp3-tag-editor.page.html',
  styleUrl: './mp3-tag-editor.page.scss',
})
export class Mp3TagEditorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly fields = FIELDS;
  protected readonly genres = GENRES;
  protected readonly items = signal<Item[]>([]);
  protected readonly selectedId = signal(0);
  protected readonly errors = signal<string[]>([]);
  protected readonly status = signal('');
  protected readonly version = signal<OutputVersion>(3);
  protected readonly v1 = signal<V1Mode>('keep');
  protected readonly template = signal('');
  private nextId = 1;

  protected readonly selected = computed(() => this.items().find((i) => i.id === this.selectedId()) ?? null);
  private readonly cover = computed<Picture | null>(() => {
    const item = this.selected();
    if (!item) return null;
    return item.cover === undefined ? item.mp3.cover : item.cover;
  });
  protected readonly hasCover = computed(() => this.cover() !== null);
  /** Anteprima come data URL, solo per immagini riconosciute dai primi byte. */
  protected readonly coverUrl = computed(() => {
    const cover = this.cover();
    const type = cover && imageType(cover.data);
    if (!cover || !type) return '';
    let binary = '';
    for (let i = 0; i < cover.data.length; i += 0x8000) binary += String.fromCharCode(...cover.data.subarray(i, i + 0x8000));
    return `data:${type};base64,${btoa(binary)}`;
  });
  protected readonly preview = computed(() => {
    const item = this.selected();
    return item ? fileName(this.template(), item.fields, item.name) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ version: String(this.version()), v1: this.v1(), template: this.template().slice(0, 200) });

  constructor() {
    this.i18n.register(M3T_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['version'] === '3') this.version.set(3);
    if (s['version'] === '4') this.version.set(4);
    if (s['v1'] === 'keep' || s['v1'] === 'add' || s['v1'] === 'remove') this.v1.set(s['v1']);
    if (typeof s['template'] === 'string') this.template.set(s['template']);
  }

  protected async addFiles(files: File[]): Promise<void> {
    this.errors.set([]);
    this.status.set('');
    const errors: string[] = [];
    let full = false;
    for (const file of files) {
      const total = this.items().reduce((n, i) => n + i.size, 0);
      if (this.items().length >= MAX_FILES || total + file.size > MAX_TOTAL) {
        full = true;
        continue;
      }
      if (file.size > MAX_FILE) {
        errors.push(this.i18n.t('m3t.err.tooBig', { name: file.name }));
        continue;
      }
      try {
        const mp3 = readMp3(new Uint8Array(await file.arrayBuffer()));
        const item: Item = { id: this.nextId++, name: file.name, size: file.size, mp3, fields: { ...mp3.fields } };
        this.items.update((list) => [...list, item]);
        if (!this.selected()) this.selectedId.set(item.id);
      } catch (e) {
        errors.push(this.i18n.t(e instanceof Mp3Error ? 'm3t.err.' + e.code : 'm3t.err.read', { name: file.name }));
      }
    }
    if (full) errors.push(this.i18n.t('m3t.err.total'));
    this.errors.set(errors);
  }

  protected badges(item: Item): string {
    const list = [item.mp3.version ? this.i18n.t('m3t.tag.v2', { v: item.mp3.version }) : this.i18n.t('m3t.tag.none')];
    if (item.mp3.v1) list.push(this.i18n.t('m3t.tag.v1'));
    return list.join(' · ');
  }

  protected remove(id: number): void {
    this.items.update((list) => list.filter((i) => i.id !== id));
    if (this.selectedId() === id) this.selectedId.set(this.items()[0]?.id ?? 0);
    this.status.set('');
  }

  protected clear(): void {
    this.items.set([]);
    this.selectedId.set(0);
    this.errors.set([]);
    this.status.set('');
  }

  private patch(id: number, change: (item: Item) => Item): void {
    this.items.update((list) => list.map((i) => (i.id === id ? change(i) : i)));
    this.status.set('');
  }

  protected setField(field: Field, value: string): void {
    this.patch(this.selectedId(), (i) => ({ ...i, fields: { ...i.fields, [field]: value } }));
  }

  protected async chooseCover(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const id = this.selectedId();
    if (!file) return;
    this.errors.set([]);
    const data = file.size <= MAX_COVER ? new Uint8Array(await file.arrayBuffer()) : null;
    const mime = data && imageType(data);
    if (!data || !mime) {
      this.errors.set([this.i18n.t('m3t.err.cover')]);
      return;
    }
    this.patch(id, (i) => ({ ...i, cover: { mime, data } }));
  }

  protected removeCover(): void {
    this.patch(this.selectedId(), (i) => ({ ...i, cover: null }));
  }

  protected applyToAll(): void {
    const source = this.selected();
    if (!source) return;
    const cover = this.cover();
    this.items.update((list) =>
      list.map((i) => {
        if (i.id === source.id) return i;
        const { artist, album, year, genre } = source.fields;
        return { ...i, fields: { ...i.fields, artist, album, year, genre }, cover: cover ?? i.cover };
      }),
    );
    this.status.set(this.i18n.t('m3t.all.done', { n: this.items().length }));
  }

  protected numberTracks(): void {
    const total = this.items().length;
    this.items.update((list) => list.map((i, k) => ({ ...i, fields: { ...i.fields, track: `${k + 1}/${total}` } })));
    this.status.set(this.i18n.t('m3t.all.done', { n: total }));
  }

  private build(item: Item): Written {
    return writeMp3(item.mp3, { fields: item.fields, cover: item.cover }, this.version(), this.v1());
  }

  private report(count: number, dropped: readonly string[]): void {
    const parts = [this.i18n.t('m3t.saved', { n: count })];
    if (dropped.length) parts.push(this.i18n.t('m3t.dropped', { list: [...new Set(dropped)].join(', ') }));
    this.status.set(parts.join(' '));
  }

  protected download(): void {
    const item = this.selected();
    if (!item) return;
    this.errors.set([]);
    try {
      const out = this.build(item);
      saveBytes(out.bytes, this.preview(), 'audio/mpeg');
      this.report(1, out.dropped);
    } catch {
      this.errors.set([this.i18n.t('m3t.err.write')]);
    }
  }

  protected async downloadZip(): Promise<void> {
    const items = this.items();
    if (items.length === 0) return;
    this.errors.set([]);
    try {
      const { zipSync } = await import('fflate');
      const names = uniqueNames(items.map((i) => fileName(this.template(), i.fields, i.name)));
      const dropped: string[] = [];
      const entries: Record<string, Uint8Array> = {};
      items.forEach((item, k) => {
        const out = this.build(item);
        dropped.push(...out.dropped);
        entries[names[k]] = out.bytes;
      });
      // l'MP3 è già compresso: nello ZIP si archivia soltanto
      saveBytes(zipSync(entries, { level: 0 }), 'mp3.zip', 'application/zip');
      this.report(items.length, dropped);
    } catch {
      this.errors.set([this.i18n.t('m3t.err.write')]);
    }
  }
}
