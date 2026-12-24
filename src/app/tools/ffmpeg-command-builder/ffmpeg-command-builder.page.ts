// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  AUDIO_FORMATS, CODECS, CONCAT_MODES, DEFAULT_CONFIG, END_MODES, FORMATS, FRAME_MODES, IMAGE_FORMATS, PRESETS, RECIPES, SCALE_FITS, SEEKS,
  SUB_MODES, buildCommand, defaultOutput, type FfmpegConfig, type Issue,
} from './ffmpeg-command-builder';
import { FFC_DICTIONARIES } from './ffmpeg-command-builder.i18n';
import { SHARE_SCHEMA } from './ffmpeg-command-builder.share';

interface Field {
  key: keyof FfmpegConfig;
  type: 'text' | 'area' | 'select' | 'check';
  options?: readonly string[];
  hint?: string;
  wide?: boolean;
}

type Shell = 'posix' | 'windows';

const text = (key: keyof FfmpegConfig, hint?: string): Field => ({ key, type: 'text', hint });
const check = (key: keyof FfmpegConfig, hint?: string): Field => ({ key, type: 'check', hint, wide: true });
const select = (key: keyof FfmpegConfig, options: readonly string[], hint?: string): Field => ({ key, type: 'select', options, hint });

/** Campi mostrati per la ricetta scelta. */
function fieldsFor(c: FfmpegConfig): Field[] {
  const input = text('input');
  const times = [text('start', 'time'), select('endMode', END_MODES), text('end', 'time')];
  const list: Record<FfmpegConfig['recipe'], Field[]> = {
    convert: [input, select('format', FORMATS), check('remux', 'remux')],
    compress: [
      input, select('codec', CODECS), text('crf', 'crf'),
      ...(c.codec === 'h264' || c.codec === 'h265' ? [select('preset', PRESETS, 'preset')] : []),
      check('copyAudio'),
    ],
    cut: [input, ...times, select('seek', SEEKS, 'seek'), check('copy', 'copy')],
    scale: [input, text('width', 'size'), text('height', 'size'), ...(c.width.trim() && c.height.trim() ? [select('fit', SCALE_FITS)] : [])],
    audio: [input, select('audioFormat', AUDIO_FORMATS)],
    gif: [input, ...times, text('fps'), text('gifWidth')],
    concat: [{ key: 'files', type: 'area', hint: 'files', wide: true }, select('concatMode', CONCAT_MODES, 'concatMode'), ...(c.concatMode === 'encode' ? [check('hasAudio')] : [])],
    subs: [input, text('subFile'), select('subMode', SUB_MODES, 'subMode'), ...(c.subMode === 'soft' ? [text('language', 'language')] : [])],
    speed: [input, text('factor', 'factor'), check('hasAudio')],
    mute: [input],
    frames: [
      input, select('frameMode', FRAME_MODES), select('imageFormat', IMAGE_FORMATS),
      ...(c.frameMode === 'single' ? [text('start', 'time')] : []),
      ...(c.frameMode === 'every' ? [text('interval')] : []),
    ],
  };
  return [...list[c.recipe], text('output', 'output'), check('overwrite', 'overwrite')];
}

@Component({
  selector: 'app-ffmpeg-command-builder',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ffmpeg-command-builder.page.html',
  styleUrl: './ffmpeg-command-builder.page.scss',
})
export class FfmpegCommandBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly cfg = signal<FfmpegConfig>({ ...DEFAULT_CONFIG });
  protected readonly recipes = RECIPES;
  protected readonly shell = signal<Shell>('posix');
  protected readonly shells = computed<SegmentOption<Shell>[]>(() => [
    { value: 'posix', label: this.i18n.t('ffc.shell.posix') },
    { value: 'windows', label: this.i18n.t('ffc.shell.windows') },
  ]);
  protected readonly fields = computed(() => fieldsFor(this.cfg()));
  protected readonly result = computed(() => buildCommand(this.cfg()));
  protected readonly command = computed(() => (this.shell() === 'posix' ? this.result().posix : this.result().windows));
  protected readonly errors = computed(() => this.messages('error'));
  protected readonly warnings = computed(() => this.messages('warn'));
  protected readonly outputPlaceholder = computed(() => defaultOutput(this.cfg()));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const c = this.cfg();
    const out: ShareData = {};
    for (const k of Object.keys(SHARE_SCHEMA)) out[k] = c[k as keyof FfmpegConfig];
    return out;
  };

  constructor() {
    this.i18n.register(FFC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    // valori già validati dallo schema
    this.cfg.update((c) => ({ ...c, ...(data as Partial<FfmpegConfig>) }));
  }

  protected set(key: keyof FfmpegConfig, value: string | boolean): void {
    this.cfg.update((c) => ({ ...c, [key]: value }));
  }

  protected value(key: keyof FfmpegConfig): string {
    return String(this.cfg()[key]);
  }

  protected invalid(key: keyof FfmpegConfig): true | null {
    return this.result().issues.some((i) => i.level === 'error' && i.field === key) || null;
  }

  protected describedBy(f: Field): string | null {
    const ids = [f.hint ? `ffc-${f.key}-hint` : '', this.invalid(f.key) ? 'ffc-errors' : ''].filter(Boolean);
    return ids.join(' ') || null;
  }

  protected clear(): void {
    this.cfg.update((c) => ({ ...DEFAULT_CONFIG, recipe: c.recipe }));
  }

  private messages(level: Issue['level']): string[] {
    return this.result()
      .issues.filter((i) => i.level === level)
      .map((i) => {
        const msg = this.i18n.t(`ffc.issue.${i.code}`, i.params);
        return i.field ? `${this.i18n.t(`ffc.f.${i.field}`)}: ${msg}` : msg;
      });
  }
}
