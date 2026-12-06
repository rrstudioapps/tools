// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { toHexOpaque } from '../color-converter/color-convert';
import { CopyButton, writeClipboard } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  EXPORT_FORMATS, HARMONY_KEYS, buildPalette, contrastOf, exportPalette, readColor, type ExportFormat, type Level, type Space, type Swatch,
} from './color-palette-generator';
import { PAL_DICTIONARIES } from './color-palette-generator.i18n';
import { SHARE_SCHEMA } from './color-palette-generator.share';

interface TileView {
  name: string;
  hex: string;
  base: boolean;
  /** Colore del testo scritto sul campione: quello con più contrasto. */
  ink: string;
  white: string;
  black: string;
  whiteLevel: Level;
  blackLevel: Level;
}

interface GroupView {
  key: string;
  label: string;
  tiles: TileView[];
}

@Component({
  selector: 'app-color-palette-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './color-palette-generator.page.html',
  styleUrl: './color-palette-generator.page.scss',
})
export class ColorPaletteGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly text = signal('#3b82f6');
  protected readonly name = signal('brand');
  protected readonly space = signal<Space>('oklch');
  protected readonly exportAs = signal<ExportFormat>('css');
  protected readonly copiedHex = signal('');

  protected readonly spaces = computed<SegmentOption<Space>[]>(() => [
    { value: 'oklch', label: this.i18n.t('pal.space.oklch') },
    { value: 'hsl', label: this.i18n.t('pal.space.hsl') },
  ]);
  protected readonly formats = computed<SegmentOption<ExportFormat>[]>(() =>
    EXPORT_FORMATS.map((f) => ({ value: f, label: this.i18n.t('pal.fmt.' + f) })),
  );

  protected readonly base = computed(() => readColor(this.text()));
  protected readonly invalid = computed(() => this.text().trim() !== '' && this.base() === null);
  // ultimo colore valido, per il selettore nativo mentre si sta digitando
  private lastHex = '#3b82f6';
  protected readonly pickerValue = computed(() => {
    const b = this.base();
    if (b) this.lastHex = toHexOpaque({ r: Math.round(b.r), g: Math.round(b.g), b: Math.round(b.b) });
    return this.lastHex;
  });

  private readonly set = computed(() => {
    const b = this.base();
    return b ? buildPalette(b, this.space()) : null;
  });

  protected readonly groups = computed<GroupView[]>(() => {
    const s = this.set();
    if (!s) return [];
    const view = (items: Swatch[]): TileView[] =>
      items.map((x) => {
        const c = contrastOf(x.hex);
        return {
          name: x.name, hex: x.hex, base: !!x.base, ink: c.best === 'white' ? '#ffffff' : '#000000',
          white: this.ratio(c.white), black: this.ratio(c.black), whiteLevel: c.whiteLevel, blackLevel: c.blackLevel,
        };
      });
    return [
      { key: 'scale', label: this.i18n.t('pal.scale'), tiles: view(s.scale) },
      ...HARMONY_KEYS.map((k) => ({ key: k, label: this.i18n.t('pal.h.' + k), tiles: view(s.harmonies[k]) })),
    ];
  });

  protected readonly exported = computed(() => {
    const s = this.set();
    return s ? exportPalette(s, this.name(), this.exportAs()) : '';
  });

  // Link di condivisione: solo le impostazioni, nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { text: this.text, name: this.name, space: this.space, exportAs: this.exportAs };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(PAL_DICTIONARIES);
  }

  /** Rapporto di contrasto con 2 decimali, nella lingua corrente. */
  private ratio(x: number): string {
    const t = (Math.round(x * 100) / 100).toFixed(2);
    return this.i18n.lang() === 'it' ? t.replace('.', ',') : t;
  }

  protected tileLabel(t: TileView): string {
    return this.i18n.t('pal.copy.tile', { name: t.name, hex: t.hex });
  }

  protected async copyTile(t: TileView): Promise<void> {
    if (await writeClipboard(t.hex)) this.copiedHex.set(t.hex);
  }
}
