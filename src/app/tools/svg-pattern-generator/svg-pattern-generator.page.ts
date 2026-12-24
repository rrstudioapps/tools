// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { isHexColor } from '../image-redact/image-redact';
import {
  DEFAULT_SETTINGS, LIMITS, PATTERNS, anglesFor, buildTile, clampInt, cssSnippet, dataUri, maxThickness, snapAngle,
  type PatternSettings, type PatternType,
} from './svg-pattern-generator';
import { SPG_DICTIONARIES } from './svg-pattern-generator.i18n';
import { SHARE_SCHEMA } from './svg-pattern-generator.share';

@Component({
  selector: 'app-svg-pattern-generator',
  imports: [CopyButton, Icon, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './svg-pattern-generator.page.html',
  styleUrl: './svg-pattern-generator.page.scss',
})
export class SvgPatternGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly patterns = PATTERNS;
  protected readonly limits = LIMITS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<PatternSettings>({ ...DEFAULT_SETTINGS });
  protected readonly scale = signal(2);
  protected readonly error = signal('');

  protected readonly angles = computed(() => anglesFor(this.settings().type));
  protected readonly angle = computed(() => snapAngle(this.settings().type, this.settings().angle).deg);
  protected readonly thicknessMax = computed(() => maxThickness(this.settings().type, this.settings().step));
  protected readonly thickness = computed(() => Math.min(this.settings().thickness, this.thicknessMax()));
  protected readonly tile = computed(() => buildTile(this.settings()));
  protected readonly uri = computed(() => dataUri(this.tile().svg));
  protected readonly css = computed(() => cssSnippet(this.settings(), this.tile()));
  protected readonly previewStyle = computed(() => ({
    'background-image': `url("${this.uri()}")`,
    'background-size': `${this.tile().width}px ${this.tile().height}px`,
  }));

  protected readonly shareState = (): ShareData => ({ ...this.settings(), scale: this.scale() });

  constructor() {
    this.i18n.register(SPG_DICTIONARIES);
  }

  protected degrees(v: number): string {
    return v.toLocaleString(this.i18n.locale());
  }

  private patch(change: Partial<PatternSettings>): void {
    this.error.set('');
    this.settings.update((s) => ({ ...s, ...change }));
  }
  protected setType(type: PatternType): void {
    this.patch({ type });
  }
  protected setStep(v: string): void {
    this.patch({ step: clampInt(v, 'step', this.settings().step) });
  }
  protected setThickness(v: string): void {
    this.patch({ thickness: clampInt(v, 'thickness', this.settings().thickness) });
  }
  protected setAngle(v: string): void {
    this.patch({ angle: Number(v) });
  }
  protected setColor(key: 'color' | 'background', v: string): void {
    if (isHexColor(v)) this.patch({ [key]: v });
  }
  protected setTransparent(transparent: boolean): void {
    this.patch({ transparent });
  }
  protected setScale(v: string): void {
    this.scale.set(clampInt(v, 'scale', this.scale()));
  }
  protected reset(): void {
    this.error.set('');
    this.settings.set({ ...DEFAULT_SETTINGS });
    this.scale.set(2);
  }

  protected restoreShared(data: ShareData): void {
    // i valori sono già validati dallo schema del link
    const next: Record<string, unknown> = { ...this.settings() };
    for (const key of Object.keys(DEFAULT_SETTINGS)) if (data[key] !== undefined) next[key] = data[key];
    this.settings.set(next as unknown as PatternSettings);
    if (typeof data['scale'] === 'number') this.scale.set(data['scale']);
  }

  private fileName(ext: string): string {
    const word = this.i18n.lang() === 'en' ? 'pattern' : 'motivo';
    return `${word}-${this.i18n.t('spg.file.' + this.settings().type)}.${ext}`;
  }

  protected downloadSvg(): void {
    saveBytes(new TextEncoder().encode(this.tile().svg), this.fileName('svg'), 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    this.error.set('');
    const k = this.scale();
    const { svg, width, height } = buildTile(this.settings(), k);
    const name = this.fileName('png');
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const canvas = document.createElement('canvas');
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      canvas.width = width * k;
      canvas.height = height * k;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('png');
      saveBytes(blob, name, 'image/png');
    } catch {
      this.error.set(this.i18n.t('spg.err.png'));
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = 0;
    }
  }
}
