// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SUB_DICTIONARIES } from './subtitle-editor.i18n';
import { SHARE_SCHEMA } from './subtitle-editor.share';
import {
  DEFAULT_LIMITS, FORMATS, FRAME_RATES, MAX_CHARS, MAX_CUES, checkCues, clean, convertText, cps, decodeBytes, fixOverlaps, formatTime,
  fpsFactor, lastEnd, mergeCues, parseSubtitles, parseTime, retime, serialize, splitCues, twoPoints,
  type Cue, type Format, type FrameRate, type Subtitles,
} from './subtitle-editor';

type Mode = 'none' | 'shift' | 'fps' | 'points';
type Part = 'all' | 'first' | 'second';

const MAX_ROWS = 200;
const MAX_PREVIEW = 100_000;
const MIME: Record<Format, string> = { srt: 'application/x-subrip', vtt: 'text/vtt', sbv: 'text/plain' };

@Component({
  selector: 'app-subtitle-editor',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subtitle-editor.page.html',
  styleUrl: './subtitle-editor.page.scss',
})
export class SubtitleEditorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly text = signal('');
  private readonly fileName = signal('');
  protected readonly second = signal('');
  protected readonly fileError = signal('');
  private readonly secondFileError = signal('');

  protected readonly output = signal<'auto' | Format>('auto');
  protected readonly mode = signal<Mode>('none');
  protected readonly shift = signal('0');
  protected readonly fpsFrom = signal<FrameRate>('25');
  protected readonly fpsTo = signal<FrameRate>('23.976');
  protected readonly cue1 = signal('1');
  protected readonly time1 = signal('');
  protected readonly cue2 = signal('');
  protected readonly time2 = signal('');
  protected readonly offset = signal('');
  protected readonly splitAt = signal('');
  protected readonly part = signal<Part>('all');
  protected readonly rebase = signal(true);
  protected readonly tags = signal(false);
  protected readonly sdh = signal(false);
  protected readonly fix = signal(false);
  protected readonly maxCps = signal(DEFAULT_LIMITS.maxCps);
  protected readonly maxLine = signal(DEFAULT_LIMITS.maxLine);

  protected readonly formats = FORMATS;
  protected readonly rates = FRAME_RATES;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['none', 'shift', 'fps', 'points'] as const).map((value) => ({ value, label: this.i18n.t('sub.mode.' + value) })),
  );
  protected readonly parts = computed<SegmentOption<Part>[]>(() =>
    (['all', 'first', 'second'] as const).map((value) => ({ value, label: this.i18n.t('sub.part.' + value) })),
  );

  protected readonly tooBig = computed(() => this.text().length > MAX_CHARS || this.second().length > MAX_CHARS);
  private readonly parsed = computed<Subtitles | null>(() => (this.text().trim() === '' || this.tooBig() ? null : parseSubtitles(this.text())));
  private readonly parsedSecond = computed<Subtitles | null>(() => (this.second().trim() === '' || this.tooBig() ? null : parseSubtitles(this.second())));

  protected readonly inputError = computed(() => {
    if (this.fileError()) return this.fileError();
    if (this.tooBig()) return this.i18n.t('sub.err.tooBig');
    const p = this.parsed();
    return p && p.cues.length === 0 ? this.i18n.t('sub.err.noCues') : '';
  });
  protected readonly secondError = computed(() => {
    if (this.secondFileError()) return this.secondFileError();
    const s = this.parsedSecond();
    return s && s.cues.length === 0 ? this.i18n.t('sub.err.noCues') : '';
  });

  protected readonly detected = computed(() => {
    const p = this.parsed();
    if (!p || p.cues.length === 0) return '';
    return this.i18n.t('sub.detected', { format: p.format.toUpperCase(), n: this.num(p.cues.length) });
  });
  protected readonly warnings = computed(() => {
    const out: string[] = [];
    const p = this.parsed();
    if (!p) return out;
    if (p.skipped.length > 0) out.push(this.i18n.t('sub.warn.skipped', { n: this.num(p.skipped.length), lines: p.skipped.slice(0, 5).join(', ') }));
    if (p.truncated) out.push(this.i18n.t('sub.warn.truncated', { n: this.num(MAX_CUES) }));
    return out;
  });

  protected readonly timeError = computed(() => {
    const p = this.parsed();
    if (!p) return '';
    if (this.mode() === 'shift' && this.shiftMs() === null) return this.i18n.t('sub.err.shift');
    if (this.mode() === 'points' && (this.time1().trim() !== '' || this.time2().trim() !== '') && !this.points(p.cues)) return this.i18n.t('sub.err.points');
    return '';
  });
  protected readonly splitError = computed(() => (this.part() !== 'all' && parseTime(this.splitAt()) === null ? this.i18n.t('sub.err.split') : ''));
  protected readonly offsetError = computed(() => (this.offset().trim() !== '' && parseTime(this.offset()) === null ? this.i18n.t('sub.err.offset') : ''));

  private shiftMs(): number | null {
    const s = this.shift().trim();
    return /^[+-]?\d{1,9}$/.test(s) ? Number(s) : null;
  }

  private points(cues: readonly Cue[]): { factor: number; offset: number } | null {
    const a = cues[Number(this.cue1()) - 1];
    const b = cues[Number(this.cue2()) - 1];
    const t1 = parseTime(this.time1());
    const t2 = parseTime(this.time2());
    return a && b && t1 !== null && t2 !== null ? twoPoints(a.start, t1, b.start, t2) : null;
  }

  /** Pulizia, tempi, unione, sovrapposizioni e divisione, in quest'ordine. */
  protected readonly cues = computed<Cue[]>(() => {
    const p = this.parsed();
    if (!p) return [];
    let list = p.cues;
    const mode = this.mode();
    if (mode === 'shift') list = retime(list, 1, this.shiftMs() ?? 0);
    else if (mode === 'fps') list = retime(list, fpsFactor(this.fpsFrom(), this.fpsTo()), 0);
    else if (mode === 'points') {
      const t = this.points(p.cues);
      if (t) list = retime(list, t.factor, t.offset);
    }
    const s = this.parsedSecond();
    if (s && s.cues.length > 0 && !this.offsetError()) {
      // il secondo file prende il formato del primo, così i tag restano coerenti
      const other = s.cues.map((c) => ({ ...c, text: convertText(c.text, s.format, p.format), settings: p.format === 'vtt' ? c.settings : undefined }));
      list = mergeCues(list, other, parseTime(this.offset()) ?? lastEnd(list));
    }
    list = clean(list, { tags: this.tags(), sdh: this.sdh() });
    if (this.fix()) list = fixOverlaps(list);
    const at = parseTime(this.splitAt());
    if (this.part() !== 'all' && at !== null) list = splitCues(list, at, this.rebase())[this.part() === 'first' ? 0 : 1];
    return list;
  });

  protected readonly outFormat = computed<Format>(() => {
    const o = this.output();
    return o === 'auto' ? (this.parsed()?.format ?? 'srt') : o;
  });
  protected readonly result = computed(() => {
    const p = this.parsed();
    return p ? serialize(this.cues(), this.outFormat(), p.format, p.header) : '';
  });
  protected readonly preview = computed(() => this.result().slice(0, MAX_PREVIEW));
  protected readonly previewCut = computed(() => this.result().length > MAX_PREVIEW);

  private readonly issues = computed(() => checkCues(this.cues(), { ...DEFAULT_LIMITS, maxCps: this.maxCps(), maxLine: this.maxLine() }));
  private readonly flagged = computed(() => this.issues().flatMap((list, i) => (list.length ? [i] : [])));
  protected readonly summary = computed(() => {
    if (!this.parsed() || this.inputError()) return '';
    return this.i18n.t('sub.summary', { n: this.num(this.cues().length), bad: this.num(this.flagged().length) });
  });
  protected readonly rows = computed(() => {
    const cues = this.cues();
    const issues = this.issues();
    const locale = this.i18n.locale();
    return this.flagged()
      .slice(0, MAX_ROWS)
      .map((i) => ({
        n: i + 1,
        start: formatTime(cues[i].start, this.outFormat()),
        text: cues[i].text,
        cps: cps(cues[i]).toLocaleString(locale, { maximumFractionDigits: 1 }),
        issues: issues[i].map((k) => this.i18n.t('sub.issue.' + k)).join(', '),
      }));
  });
  protected readonly rowsCut = computed(() => this.flagged().length > MAX_ROWS);
  protected readonly maxRows = MAX_ROWS;

  protected num(n: number): string {
    return n.toLocaleString(this.i18n.locale());
  }

  // Link di condivisione: solo impostazioni, mai il testo
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    output: this.output, mode: this.mode, shift: this.shift, fpsFrom: this.fpsFrom, fpsTo: this.fpsTo,
    tags: this.tags, sdh: this.sdh, fix: this.fix, maxCps: this.maxCps, maxLine: this.maxLine,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SUB_DICTIONARIES);
  }

  protected setLimit(target: WritableSignal<number>, raw: string, min: number, max: number, fallback: number): void {
    target.set(Math.min(max, Math.max(min, Math.floor(Number(raw)) || fallback)));
  }

  protected async load(file: File, main: boolean): Promise<void> {
    const error = main ? this.fileError : this.secondFileError;
    error.set('');
    // UTF-16 occupa fino a due byte per carattere
    if (file.size > MAX_CHARS * 2) {
      error.set(this.i18n.t('sub.err.tooBig'));
      return;
    }
    try {
      const content = decodeBytes(new Uint8Array(await file.arrayBuffer()));
      if (main) {
        this.text.set(content);
        this.fileName.set(file.name.replace(/\.(srt|vtt|sbv|txt)$/i, ''));
      } else {
        this.second.set(content);
      }
    } catch {
      error.set(this.i18n.t('sub.err.read'));
    }
  }

  protected setSecond(value: string): void {
    this.secondFileError.set('');
    this.second.set(value);
  }

  protected setText(value: string): void {
    this.fileError.set('');
    this.text.set(value);
  }

  protected reset(): void {
    for (const s of [this.text, this.second, this.fileName, this.fileError, this.secondFileError, this.time1, this.time2, this.cue2, this.offset, this.splitAt]) s.set('');
    this.cue1.set('1');
    this.part.set('all');
  }

  protected download(): void {
    const format = this.outFormat();
    const suffix = this.part() === 'all' ? '' : this.part() === 'first' ? '-1' : '-2';
    const name = safeFileName(this.fileName(), this.i18n.t('sub.file')) + suffix + '.' + format;
    saveBytes(new TextEncoder().encode(this.result()), name, `${MIME[format]};charset=utf-8`);
  }
}
