// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ALIGNS,
  DEFAULT_FILL,
  DEFAULT_OPTIONS,
  FONT_IDS,
  MAX_TEXT,
  WIDTH_LIMITS,
  clampSpacing,
  clampWidth,
  cleanFill,
  renderArt,
  type Align,
  type FontId,
} from './ascii-art-text';
import { artToPng } from './ascii-art-text.render';
import { ASCII_ART_TEXT_DICTIONARIES } from './ascii-art-text.i18n';
import { SHARE_SCHEMA } from './ascii-art-text.share';

@Component({
  selector: 'app-ascii-art-text',
  imports: [CopyButton, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ascii-art-text.page.html',
  styleUrl: './ascii-art-text.page.scss',
})
export class AsciiArtTextPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxText = MAX_TEXT;
  protected readonly widthLimits = WIDTH_LIMITS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly text = signal('rrstudio');
  protected readonly font = signal<FontId>(DEFAULT_OPTIONS.font);
  /** Quello che c'è nel campo (può essere vuoto o più lungo di un carattere); si usa `cleanFill`. */
  protected readonly fillText = signal(DEFAULT_FILL);
  protected readonly width = signal(DEFAULT_OPTIONS.width);
  protected readonly align = signal<Align>(DEFAULT_OPTIONS.align);
  protected readonly spacing = signal(DEFAULT_OPTIONS.spacing);
  protected readonly status = signal('');
  protected readonly error = signal('');
  protected readonly working = signal(false);

  protected readonly fontOptions = computed<SegmentOption<FontId>[]>(() => FONT_IDS.map((f) => ({ value: f, label: this.i18n.t('aart.font.' + f) })));
  protected readonly alignOptions = computed<SegmentOption<Align>[]>(() => ALIGNS.map((a) => ({ value: a, label: this.i18n.t('aart.align.' + a) })));

  protected readonly result = computed(() =>
    renderArt(this.text(), { font: this.font(), fill: this.fillText(), width: this.width(), align: this.align(), spacing: this.spacing() }),
  );
  protected readonly hasOutput = computed(() => this.result().text !== '');
  protected readonly unsupportedText = computed(() => this.result().unsupported.map((c) => (c.trim() === '' ? `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : c)).join(' '));

  protected readonly shareState = (): ShareData => ({
    text: this.text().slice(0, MAX_TEXT),
    font: this.font(),
    fill: cleanFill(this.fillText()),
    width: this.width(),
    align: this.align(),
    spacing: this.spacing(),
  });

  constructor() {
    this.i18n.register(ASCII_ART_TEXT_DICTIONARIES);
  }

  protected setText(v: string): void {
    this.text.set(v.slice(0, MAX_TEXT));
    this.status.set('');
  }
  protected setWidth(field: HTMLInputElement): void {
    this.width.set(clampWidth(field.value, this.width()));
    // il campo mostra il valore usato, anche quando il segnale non cambia
    field.value = String(this.width());
  }
  protected setSpacing(field: HTMLInputElement): void {
    this.spacing.set(clampSpacing(field.value, this.spacing()));
    field.value = String(this.spacing());
  }

  protected clear(): void {
    this.text.set('');
    this.status.set('');
    this.error.set('');
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['text'] === 'string') this.setText(s['text']);
    if (s['font'] === 'block' || s['font'] === 'slant' || s['font'] === 'small') this.font.set(s['font']);
    if (typeof s['fill'] === 'string') this.fillText.set(cleanFill(s['fill']));
    if (typeof s['width'] === 'number') this.width.set(clampWidth(s['width']));
    if (s['align'] === 'left' || s['align'] === 'center' || s['align'] === 'right') this.align.set(s['align']);
    if (typeof s['spacing'] === 'number') this.spacing.set(clampSpacing(s['spacing']));
  }

  protected downloadTxt(): void {
    if (!this.hasOutput()) return;
    saveBytes(new TextEncoder().encode(this.result().text + '\n'), 'ascii-art.txt', 'text/plain;charset=utf-8');
    this.status.set(this.i18n.t('aart.done.txt'));
  }

  protected async downloadPng(): Promise<void> {
    const r = this.result();
    if (!this.hasOutput() || this.working()) return;
    this.working.set(true);
    this.error.set('');
    try {
      saveBytes(await artToPng(r.text, r.columns, r.rows), 'ascii-art.png', 'image/png');
      this.status.set(this.i18n.t('aart.done.png'));
    } catch {
      this.error.set(this.i18n.t('aart.err.png'));
    } finally {
      this.working.set(false);
    }
  }
}
