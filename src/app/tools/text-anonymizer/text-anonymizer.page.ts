// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { ANZ_DICTIONARIES } from './text-anonymizer.i18n';
import { SHARE_SCHEMA } from './text-anonymizer.share';
import {
  KINDS, MAX_CHARS, MAX_ENTRIES, MAX_WORDS, anonymize, parseMap, parseWords, restore, serializeMap, toMap, type Kind, type Result,
} from './text-anonymizer';

type Mode = 'anonymize' | 'restore';

const MAX_ROWS = 300;
const DETECTORS: readonly Kind[] = KINDS.filter((k) => k !== 'word');

@Component({
  selector: 'app-text-anonymizer',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './text-anonymizer.page.html',
  styleUrl: './text-anonymizer.page.scss',
})
export class TextAnonymizerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('anonymize');
  protected readonly text = signal('');
  protected readonly words = signal('');
  protected readonly kinds = signal<readonly Kind[]>(DETECTORS);
  private readonly keep = signal<ReadonlySet<string>>(new Set());
  protected readonly answer = signal('');
  private readonly loadedMap = signal<Map<string, string> | null>(null);
  protected readonly mapName = signal('');
  protected readonly textError = signal('');
  protected readonly mapError = signal('');

  protected readonly detectors = DETECTORS;
  protected readonly maxRows = MAX_ROWS;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['anonymize', 'restore'] as const).map((value) => ({ value, label: this.i18n.t('anz.mode.' + value) })),
  );

  private readonly wordList = computed(() => parseWords(this.words()));
  protected readonly wordsNote = computed(() => (this.wordList().length > MAX_WORDS ? this.i18n.t('anz.words.tooMany', { max: MAX_WORDS }) : ''));

  protected readonly inputError = computed(() => {
    if (this.textError()) return this.textError();
    if (this.text().length > MAX_CHARS) return this.i18n.t('anz.err.tooBig', { max: this.num(MAX_CHARS) });
    return this.result()?.tooMany ? this.i18n.t('anz.err.tooMany', { max: this.num(MAX_ENTRIES) }) : '';
  });

  private readonly result = computed<Result | null>(() => {
    const text = this.text();
    if (text === '' || text.length > MAX_CHARS) return null;
    const tags = Object.fromEntries(KINDS.map((k) => [k, this.i18n.t('anz.tag.' + k)])) as Record<Kind, string>;
    return anonymize(text, { kinds: this.kinds(), words: this.wordList(), tags, keep: this.keep() });
  });

  protected readonly output = computed(() => this.result()?.text ?? '');
  private readonly map = computed(() => toMap(this.result()?.entries ?? []));
  protected readonly mapSize = computed(() => this.map().size);
  protected readonly entries = computed(() => this.result()?.entries ?? []);
  protected readonly rows = computed(() => this.entries().slice(0, MAX_ROWS));
  protected readonly summary = computed(() => {
    const r = this.result();
    if (!r || r.tooMany) return '';
    const total = r.entries.reduce((n, e) => n + (e.kept ? 0 : e.count), 0);
    return total === 0 ? this.i18n.t('anz.none') : this.i18n.t('anz.summary', { total: this.num(total), n: this.num(this.mapSize()) });
  });

  /** Mappa usata per il ripristino: quella caricata da file, altrimenti quella di questa sessione. */
  private readonly restoreMap = computed(() => this.loadedMap() ?? this.map());
  protected readonly mapStatus = computed(() => {
    if (this.loadedMap()) return this.i18n.t('anz.map.loaded', { name: this.mapName(), n: this.num(this.restoreMap().size) });
    return this.restoreMap().size > 0 ? this.i18n.t('anz.map.session', { n: this.num(this.restoreMap().size) }) : this.i18n.t('anz.map.missing');
  });
  private readonly restored = computed(() =>
    this.answer() === '' || this.answer().length > MAX_CHARS * 2 || this.restoreMap().size === 0 ? null : restore(this.answer(), this.restoreMap()),
  );
  protected readonly restoredText = computed(() => this.restored()?.text ?? '');
  protected readonly answerError = computed(() => (this.answer().length > MAX_CHARS * 2 ? this.i18n.t('anz.err.tooBig', { max: this.num(MAX_CHARS * 2) }) : ''));
  protected readonly restoreSummary = computed(() => {
    const r = this.restored();
    return r ? this.i18n.t('anz.restored', { n: this.num(r.replaced) }) : '';
  });
  protected readonly unknown = computed(() => {
    const list = this.restored()?.unknown ?? [];
    return list.length ? this.i18n.t('anz.unknown', { list: list.slice(0, 10).join(', ') }) : '';
  });

  protected num(n: number): string {
    return n.toLocaleString(this.i18n.locale());
  }

  // Link di condivisione: solo i tipi di dato scelti
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ kinds: [...this.kinds()] });
  protected restoreShared(data: ShareData): void {
    const kinds = data['kinds'];
    if (Array.isArray(kinds)) this.kinds.set(DETECTORS.filter((k) => kinds.includes(k)));
  }

  constructor() {
    this.i18n.register(ANZ_DICTIONARIES);
  }

  protected setText(value: string): void {
    this.textError.set('');
    this.text.set(value);
  }

  protected toggleKind(kind: Kind, on: boolean): void {
    this.kinds.update((list) => DETECTORS.filter((k) => (k === kind ? on : list.includes(k))));
  }

  protected toggleEntry(value: string, replace: boolean): void {
    this.keep.update((set) => {
      const next = new Set(set);
      if (replace) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  protected async loadText(file: File): Promise<void> {
    this.textError.set('');
    // UTF-8 usa al massimo quattro byte per carattere
    if (file.size > MAX_CHARS * 4) {
      this.textError.set(this.i18n.t('anz.err.tooBig', { max: this.num(MAX_CHARS) }));
      return;
    }
    try {
      this.text.set(await file.text());
    } catch {
      this.textError.set(this.i18n.t('anz.err.read'));
    }
  }

  protected async loadMap(file: File): Promise<void> {
    this.mapError.set('');
    let map: Map<string, string> | null = null;
    try {
      // una mappa con il massimo delle voci sta ampiamente in 4 MB
      if (file.size <= 4 * 1024 * 1024) map = parseMap(await file.text());
    } catch {
      map = null;
    }
    this.loadedMap.set(map);
    this.mapName.set(map ? file.name : '');
    if (!map) this.mapError.set(this.i18n.t('anz.err.map'));
  }

  protected reset(): void {
    for (const s of [this.text, this.words, this.answer, this.mapName, this.textError, this.mapError]) s.set('');
    this.keep.set(new Set());
    this.loadedMap.set(null);
  }

  protected downloadText(): void {
    this.save(this.output(), this.i18n.t('anz.file.text'), 'text/plain');
  }

  protected downloadMap(): void {
    this.save(serializeMap(this.map()), this.i18n.t('anz.file.map'), 'application/json');
  }

  protected downloadRestored(): void {
    this.save(this.restoredText(), this.i18n.t('anz.file.restored'), 'text/plain');
  }

  private save(content: string, name: string, type: string): void {
    saveBytes(new TextEncoder().encode(content), name, `${type};charset=utf-8`);
  }
}
