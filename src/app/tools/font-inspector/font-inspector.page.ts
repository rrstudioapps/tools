// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  FontError, MAX_FILE_BYTES, blockCoverage, countCharacters, fontFaceCss, parseFont, sampleCharacters,
  type FontErrorCode, type FontInfo, type Metrics,
} from './font-inspector';
import { FIN_DICTIONARIES } from './font-inspector.i18n';
import { SHARE_SCHEMA } from './font-inspector.share';

const SAMPLE_STEP = 256;
const NAME_FIELDS: readonly (readonly [string, number, number?])[] = [
  ['family', 16, 1], ['style', 17, 2], ['full', 4], ['postscript', 6], ['version', 5], ['designer', 9],
  ['manufacturer', 8], ['copyright', 0], ['trademark', 7], ['license', 13], ['licenseUrl', 14],
];
const METRIC_KEYS: readonly (keyof Metrics)[] = [
  'glyphs', 'unitsPerEm', 'ascender', 'descender', 'lineGap', 'typoAscender', 'typoDescender', 'typoLineGap',
  'winAscent', 'winDescent', 'xHeight', 'capHeight', 'weightClass', 'widthClass', 'italicAngle',
];
const NAMED_FEATURES = [
  'kern', 'liga', 'calt', 'clig', 'dlig', 'hlig', 'smcp', 'c2sc', 'onum', 'lnum', 'tnum', 'pnum', 'frac', 'zero', 'salt', 'case',
  'sups', 'subs', 'ordn', 'swsh',
];
/** Funzioni che il browser applica da sé: nell'anteprima partono spuntate. */
const DEFAULT_ON = ['kern', 'liga', 'calt', 'clig'];

@Component({
  selector: 'app-font-inspector',
  imports: [FileDrop, PrivacyNote, ShareLink, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './font-inspector.page.html',
  styleUrl: './font-inspector.page.scss',
})
export class FontInspectorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxMb = MAX_FILE_BYTES / 1024 / 1024;

  protected readonly info = signal<FontInfo | null>(null);
  protected readonly fileName = signal('');
  private readonly fileBytes = signal(0);
  protected readonly loading = signal(false);
  private readonly errorCode = signal<FontErrorCode | null>(null);
  /** Nome CSS del font caricato per l'anteprima; vuoto se non disponibile. */
  protected readonly family = signal('');
  protected readonly previewFailed = signal(false);
  private readonly customText = signal<string | null>(null);
  protected readonly size = signal(32);
  protected readonly withRange = signal(false);
  private readonly axisValues = signal<Record<string, number>>({});
  private readonly toggled = signal<Record<string, boolean>>({});
  private readonly sampleLimit = signal(SAMPLE_STEP);

  private face: FontFace | null = null;
  /** Cambia a ogni caricamento (e all'uscita): i risultati vecchi si scartano. */
  private run = 0;

  protected readonly errorText = computed(() => {
    const code = this.errorCode();
    return code ? this.i18n.t('fin.err.' + code, { max: this.maxMb }) : '';
  });
  protected readonly text = computed(() => this.customText() ?? this.i18n.t('fin.sample'));

  protected readonly details = computed(() => {
    const info = this.info();
    if (!info) return [];
    const rows: { key: string; label: string; value: string }[] = [];
    const add = (key: string, value: string | undefined): void => {
      if (value) rows.push({ key, label: this.i18n.t(key), value });
    };
    for (const [field, id, fallback] of NAME_FIELDS) {
      add('fin.name.' + field, info.names.get(id) ?? (fallback === undefined ? undefined : info.names.get(fallback)));
    }
    const outlines = info.readable ? ` (${this.i18n.t('fin.outlines.' + info.outlines)})` : '';
    add('fin.format', info.format.toUpperCase() + outlines);
    add('fin.fileSize', `${this.number(this.fileBytes() / 1024, 1)} kB`);
    add('fin.created', info.created);
    add('fin.vendor', info.vendor);
    add('fin.embedding', info.embedding && this.i18n.t('fin.embedding.' + info.embedding));
    return rows;
  });

  protected readonly metrics = computed(() => {
    const info = this.info();
    if (!info?.readable) return [];
    const rows: { key: string; label: string; value: string }[] = [];
    const add = (key: string, value: string): number => rows.push({ key, label: this.i18n.t(key), value });
    add('fin.m.characters', this.number(countCharacters(info.ranges)));
    for (const key of METRIC_KEYS) {
      const value = info.metrics[key];
      if (value !== undefined) add('fin.m.' + key, this.number(value, 3));
    }
    add('fin.monospace', this.i18n.t(info.monospace ? 'fin.yes' : 'fin.no'));
    return rows;
  });

  protected readonly toggles = computed(() =>
    (this.info()?.features ?? []).flatMap((tag) => {
      const numbered = /^(ss|cv)(\d\d)$/.exec(tag);
      if (!numbered && !NAMED_FEATURES.includes(tag)) return [];
      const label = numbered ? this.i18n.t('fin.feat.' + numbered[1], { n: Number(numbered[2]) }) : this.i18n.t('fin.feat.' + tag);
      return [{ tag, label, on: this.toggled()[tag] ?? DEFAULT_ON.includes(tag) }];
    }),
  );
  protected readonly featureSettings = computed(() => {
    const changed = Object.entries(this.toggled()).map(([tag, on]) => `"${tag}" ${on ? 1 : 0}`);
    return changed.join(', ') || 'normal';
  });

  protected readonly axes = computed(() => (this.info()?.axes ?? []).map((a) => ({ ...a, value: this.axisValues()[a.tag] ?? a.def })));
  protected readonly variationSettings = computed(() => {
    // solo tag di 4 caratteri semplici: il resto renderebbe non valida tutta la proprietà CSS
    const parts = this.axes().filter((a) => /^[A-Za-z0-9 ]{4}$/.test(a.tag)).map((a) => `"${a.tag}" ${a.value}`);
    return parts.join(', ') || 'normal';
  });

  protected readonly coverage = computed(() => blockCoverage(this.info()?.ranges ?? []));
  protected readonly characters = computed(() => sampleCharacters(this.info()?.ranges ?? [], this.sampleLimit()));
  protected readonly hasMore = computed(() => this.characters().length === this.sampleLimit());
  protected readonly css = computed(() => {
    const info = this.info();
    return info ? fontFaceCss(info, this.fileName(), this.withRange()) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    // il testo di prova predefinito dipende dalla lingua: nel link va solo se cambiato
    const text = this.customText();
    return { ...(text === null ? {} : { text: text.slice(0, 300) }), size: this.size(), range: this.withRange() };
  };
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['text'] === 'string') this.customText.set(s['text']);
    if (typeof s['size'] === 'number') this.size.set(s['size']);
    if (typeof s['range'] === 'boolean') this.withRange.set(s['range']);
  }

  constructor() {
    this.i18n.register(FIN_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.run++;
      this.removeFace();
    });
  }

  protected async load(file: File): Promise<void> {
    this.clear();
    const run = this.run;
    this.loading.set(true);
    try {
      if (file.size > MAX_FILE_BYTES) throw new FontError('tooBig');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await parseFont(bytes);
      if (run !== this.run) return;
      this.fileName.set(file.name);
      this.fileBytes.set(file.size);
      this.info.set(info);
      await this.showPreview(bytes, run);
    } catch (error) {
      if (run === this.run) this.errorCode.set(error instanceof FontError ? error.code : 'corrupt');
    } finally {
      if (run === this.run) this.loading.set(false);
    }
  }

  private async showPreview(bytes: Uint8Array, run: number): Promise<void> {
    const name = `rr-font-preview-${run}`;
    try {
      const face = new FontFace(name, bytes as BufferSource);
      await face.load();
      if (run !== this.run) return;
      document.fonts.add(face);
      this.face = face;
      this.family.set(name);
    } catch {
      if (run === this.run) this.previewFailed.set(true);
    }
  }

  private removeFace(): void {
    if (this.face) document.fonts.delete(this.face);
    this.face = null;
  }

  protected clear(): void {
    this.run++;
    this.removeFace();
    this.info.set(null);
    this.fileName.set('');
    this.family.set('');
    this.previewFailed.set(false);
    this.errorCode.set(null);
    this.loading.set(false);
    this.axisValues.set({});
    this.toggled.set({});
    this.sampleLimit.set(SAMPLE_STEP);
  }

  protected setText(value: string): void {
    this.customText.set(value);
  }

  protected setSize(value: string): void {
    this.size.set(Number(value));
  }

  protected setAxis(tag: string, value: string): void {
    this.axisValues.update((v) => ({ ...v, [tag]: Number(value) }));
  }

  protected setInstance(coords: number[]): void {
    const axes = this.info()?.axes ?? [];
    this.axisValues.set(Object.fromEntries(axes.map((a, i) => [a.tag, coords[i]])));
  }

  protected setFeature(tag: string, on: boolean): void {
    this.toggled.update((t) => ({ ...t, [tag]: on }));
  }

  protected more(): void {
    this.sampleLimit.update((n) => n + SAMPLE_STEP * 2);
  }

  protected number(value: number, decimals = 0): string {
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: decimals }).format(value);
  }
}
