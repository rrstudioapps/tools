// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { bindSvgPreview } from '../../shared/svg-preview';
import { SBG_DICTIONARIES } from './svg-badge-generator.i18n';
import { SHARE_SCHEMA } from './svg-badge-generator.share';
import {
  DEFAULT_LABEL_BG, DEFAULT_VALUE_BG, FONT_FAMILY, MAX_TEXT, STYLES, badgeFileName, buildBadge, fallbackMeasure, htmlSnippet, isSafeUrl,
  markdownSnippet, parseColor, type BadgeError, type BadgeStyle, type Measure,
} from './svg-badge-generator';

@Component({
  selector: 'app-svg-badge-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './svg-badge-generator.page.html',
  styleUrl: './svg-badge-generator.page.scss',
})
export class SvgBadgeGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxText = MAX_TEXT;

  protected readonly label = signal('build');
  protected readonly value = signal('passing');
  protected readonly labelBg = signal(DEFAULT_LABEL_BG);
  protected readonly valueBg = signal(DEFAULT_VALUE_BG);
  protected readonly style = signal<BadgeStyle>('flat');
  protected readonly icon = signal('');
  protected readonly iconBox = signal('24');
  protected readonly src = signal('');
  protected readonly link = signal('');

  protected readonly colorFields = [
    { id: 'sbg-label-bg', label: 'sbg.labelBg', error: 'labelBg', value: this.labelBg, fallback: DEFAULT_LABEL_BG },
    { id: 'sbg-value-bg', label: 'sbg.valueBg', error: 'valueBg', value: this.valueBg, fallback: DEFAULT_VALUE_BG },
  ] as const;

  protected readonly styles = computed<SegmentOption<BadgeStyle>[]>(() => STYLES.map((s) => ({ value: s, label: this.i18n.t('sbg.style.' + s) })));

  /** Nel prerender si stima; nel browser si passa alla misura vera con il canvas. */
  private readonly measure = signal<Measure>(fallbackMeasure);
  private readonly result = computed(() =>
    buildBadge(
      {
        label: this.label(), value: this.value(), labelBg: this.labelBg(), valueBg: this.valueBg(), style: this.style(), icon: this.icon(),
        iconBox: this.iconBox(),
      },
      this.measure(),
    ),
  );
  protected readonly badge = computed(() => {
    const r = this.result();
    return r.ok ? r.badge : null;
  });
  private readonly errors = computed<BadgeError[]>(() => {
    const r = this.result();
    return r.ok ? [] : r.errors;
  });
  protected readonly errorTexts = computed(() => this.errors().map((e) => this.i18n.t('sbg.err.' + e, { max: MAX_TEXT })));
  protected readonly preview = signal<string | null>(null);

  protected readonly fileName = computed(() => badgeFileName(this.label(), this.value()));
  protected readonly srcUsed = computed(() => this.src().trim() || this.fileName());
  protected readonly urlError = computed(() => !isSafeUrl(this.src()) || !isSafeUrl(this.link()));
  protected readonly markdown = computed(() => {
    const b = this.badge();
    return b && !this.urlError() ? markdownSnippet(b.alt, this.srcUsed(), this.link()) : '';
  });
  protected readonly html = computed(() => {
    const b = this.badge();
    return b && !this.urlError() ? htmlSnippet(b, this.srcUsed(), this.link()) : '';
  });
  protected readonly contrastText = computed(() => {
    const b = this.badge();
    if (!b) return '';
    const format = (n: number) => {
      const s = (Math.floor(n * 100) / 100).toFixed(2);
      return this.i18n.lang() === 'it' ? s.replace('.', ',') : s;
    };
    const value = format(b.valueText.ratio);
    return b.labelText
      ? this.i18n.t('sbg.contrast.both', { label: format(b.labelText.ratio), value })
      : this.i18n.t('sbg.contrast.value', { value });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    label: this.label, value: this.value, labelBg: this.labelBg, valueBg: this.valueBg, style: this.style, icon: this.icon,
    iconBox: this.iconBox, src: this.src, link: this.link,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SBG_DICTIONARIES);
    bindSvgPreview(() => this.badge()?.svg ?? '', this.preview);
    afterNextRender(() => {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return;
      this.measure.set((text, size, bold) => {
        ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT_FAMILY}`;
        return ctx.measureText(text).width;
      });
    });
  }

  protected hasError(code: BadgeError | 'long'): boolean {
    return this.errors().includes(code);
  }

  /** Il selettore di colore del browser vuole sempre la forma `#rrggbb`. */
  protected pickerValue(value: string, fallback: string): string {
    return parseColor(value) ?? fallback;
  }

  protected download(): void {
    const b = this.badge();
    if (b) saveBytes(new TextEncoder().encode(b.svg), this.fileName(), 'image/svg+xml');
  }

  protected clear(): void {
    this.label.set('');
    this.value.set('');
    this.icon.set('');
    this.iconBox.set('24');
    this.src.set('');
    this.link.set('');
    this.labelBg.set(DEFAULT_LABEL_BG);
    this.valueBg.set(DEFAULT_VALUE_BG);
    this.style.set('flat');
  }
}
