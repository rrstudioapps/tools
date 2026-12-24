// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  COLORS, COLOR_NAMES, DEFAULT_PAPER, FORMATS, ORIENTATIONS, PAPER_TYPES, buildSheet, pageSize, svgPath, validate,
  type PaperError, type PaperOptions,
} from './printable-paper';
import { PPP_DICTIONARIES } from './printable-paper.i18n';
import { SHARE_SCHEMA } from './printable-paper.share';

type NumberField = 'weight' | 'margin' | 'spacing' | 'pages';
type ChoiceField = 'type' | 'format' | 'orientation' | 'color';

@Component({
  selector: 'app-printable-paper',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './printable-paper.page.html',
  styleUrl: './printable-paper.page.scss',
})
export class PrintablePaperPage {
  protected readonly i18n = inject(I18nService);

  protected readonly types = PAPER_TYPES;
  protected readonly formats = FORMATS;
  protected readonly orientations = ORIENTATIONS;
  protected readonly colors = COLOR_NAMES;

  protected readonly choices = signal<Pick<PaperOptions, ChoiceField>>({
    type: DEFAULT_PAPER.type,
    format: DEFAULT_PAPER.format,
    orientation: DEFAULT_PAPER.orientation,
    color: DEFAULT_PAPER.color,
  });
  /** I numeri restano testo finché non si leggono; `null` = valore predefinito, scritto nella lingua corrente. */
  protected readonly texts = signal<Record<NumberField, string | null>>({ weight: null, margin: null, spacing: null, pages: null });

  private readonly options = computed<PaperOptions>(() => {
    const read = (key: NumberField): number => {
      const text = this.texts()[key];
      return text === null ? DEFAULT_PAPER[key] : (parseDecimal(text, this.i18n.lang()) ?? Number.NaN);
    };
    return { ...this.choices(), weight: read('weight'), margin: read('margin'), spacing: read('spacing'), pages: read('pages') };
  });
  protected readonly errors = computed<PaperError[]>(() => validate(this.options()));
  protected readonly usesSpacing = computed(() => this.choices().type === 'dots' || this.choices().type === 'iso');

  protected readonly preview = computed(() => {
    if (this.errors().length) return null;
    const sheet = buildSheet(this.options());
    return {
      viewBox: `0 0 ${sheet.width} ${sheet.height}`,
      color: COLORS[this.choices().color],
      layers: sheet.layers.map((l) => ({ width: l.width, d: svgPath(l.segments) })),
    };
  });
  protected readonly sizeText = computed(() => {
    const [w, h] = pageSize(this.choices().format, this.choices().orientation);
    const lang = this.i18n.lang();
    return this.i18n.t('ppp.size', { w: formatNumber(w, lang), h: formatNumber(h, lang) });
  });

  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const o = this.options();
    const data: ShareData = { ...this.choices() };
    for (const key of ['weight', 'margin', 'spacing', 'pages'] as const) if (Number.isFinite(o[key])) data[key] = o[key];
    return data;
  };

  constructor() {
    this.i18n.register(PPP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    for (const key of ['type', 'format', 'orientation', 'color'] as const) {
      const v = data[key];
      if (typeof v === 'string') this.setChoice(key, v);
    }
    for (const key of ['weight', 'margin', 'spacing', 'pages'] as const) {
      const v = data[key];
      if (typeof v === 'number') this.setText(key, formatNumber(v, this.i18n.lang()));
    }
  }

  protected value(key: NumberField): string {
    return this.texts()[key] ?? formatNumber(DEFAULT_PAPER[key], this.i18n.lang());
  }

  protected setText(key: NumberField, text: string): void {
    this.texts.update((t) => ({ ...t, [key]: text }));
    this.failed.set(false);
  }

  protected setChoice(key: ChoiceField, value: string): void {
    this.choices.update((c) => ({ ...c, [key]: value }));
    this.failed.set(false);
  }

  protected hasError(code: PaperError): boolean {
    return this.errors().includes(code);
  }

  protected reset(): void {
    this.choices.set({ type: DEFAULT_PAPER.type, format: DEFAULT_PAPER.format, orientation: DEFAULT_PAPER.orientation, color: DEFAULT_PAPER.color });
    this.texts.set({ weight: null, margin: null, spacing: null, pages: null });
    this.failed.set(false);
  }

  protected async download(): Promise<void> {
    if (this.busy() || this.errors().length) return;
    const options = this.options();
    const name = this.i18n.t('ppp.file.' + options.type);
    this.busy.set(true);
    this.failed.set(false);
    try {
      const { buildPaperPdf } = await import('./printable-paper-pdf');
      saveBytes(await buildPaperPdf(options, this.i18n.t('ppp.type.' + options.type)), `${name}.pdf`, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
