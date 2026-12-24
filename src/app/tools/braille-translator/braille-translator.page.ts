// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrintButton } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { BRL_DICTIONARIES } from './braille-translator.i18n';
import { MAX_SHARED, SHARE_SCHEMA } from './braille-translator.share';
import {
  MAX_CELLS,
  MAX_INPUT,
  MIN_CELLS,
  brailleSvg,
  drawBraille,
  fromBraille,
  toBraille,
  type BrailleLang,
} from './braille-translator';

type Direction = 'to' | 'from';

@Component({
  selector: 'app-braille-translator',
  imports: [CopyButton, PrintButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './braille-translator.page.html',
  styleUrl: './braille-translator.page.scss',
})
export class BrailleTranslatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly max = MAX_INPUT;
  protected readonly minCells = MIN_CELLS;
  protected readonly maxCells = MAX_CELLS;
  protected readonly lang = signal<BrailleLang>(this.i18n.lang() === 'en' ? 'en' : 'it');
  protected readonly direction = signal<Direction>('to');
  protected readonly text = signal('');
  protected readonly cellsPerLine = signal(30);
  protected readonly showEmpty = signal(false);
  protected readonly large = signal(false);

  protected readonly langs = computed<SegmentOption<BrailleLang>[]>(() => [
    { value: 'it', label: this.i18n.t('brl.lang.it') },
    { value: 'en', label: this.i18n.t('brl.lang.en') },
  ]);
  protected readonly directions = computed<SegmentOption<Direction>[]>(() => [
    { value: 'to', label: this.i18n.t('brl.direction.to') },
    { value: 'from', label: this.i18n.t('brl.direction.from') },
  ]);
  protected readonly result = computed(() => (this.direction() === 'to' ? toBraille : fromBraille)(this.text(), this.lang()));
  protected readonly hasOutput = computed(() => this.result().text.trim() !== '');
  protected readonly drawing = computed(() => (this.direction() === 'to' ? drawBraille(this.result().text, this.cellsPerLine()) : null));
  protected readonly scale = computed(() => (this.large() ? 2 : 1));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    lang: this.lang(),
    direction: this.direction(),
    text: this.text().slice(0, MAX_SHARED),
    cells: this.cellsPerLine(),
    empty: this.showEmpty(),
    large: this.large(),
  });

  constructor() {
    this.i18n.register(BRL_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['lang'] === 'it' || data['lang'] === 'en') this.lang.set(data['lang']);
    if (data['direction'] === 'to' || data['direction'] === 'from') this.direction.set(data['direction']);
    if (typeof data['text'] === 'string') this.text.set(data['text']);
    if (typeof data['cells'] === 'number') this.cellsPerLine.set(data['cells']);
    if (typeof data['empty'] === 'boolean') this.showEmpty.set(data['empty']);
    if (typeof data['large'] === 'boolean') this.large.set(data['large']);
  }

  protected setCells(input: HTMLInputElement): void {
    const n = Math.trunc(Number(input.value));
    const clamped = Math.min(MAX_CELLS, Math.max(MIN_CELLS, n || this.cellsPerLine()));
    this.cellsPerLine.set(clamped);
    input.value = String(clamped);
  }

  protected download(): void {
    const drawing = this.drawing();
    if (!drawing) return;
    const svg = brailleSvg(drawing, this.showEmpty(), this.scale());
    saveBytes(new Blob([svg], { type: 'image/svg+xml' }), 'braille.svg', 'image/svg+xml');
  }
}
