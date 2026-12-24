// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './video-bitrate-calculator.share';
import { VIDEO_BITRATE_CALCULATOR_DICTIONARIES } from './video-bitrate-calculator.i18n';
import {
  MAX_OVERHEAD, MAX_TRACKS, RATE_UNITS, SIZE_UNITS, SIZE_UNIT_IDS, audioBitsPerSecond, clockText, durationFor, fileSize, toSeconds,
  videoBitrateFor, type RateUnit, type SizeUnit,
} from './video-bitrate-calculator';

type Mode = 'size' | 'bitrate' | 'duration';
const MODES: readonly Mode[] = ['size', 'bitrate', 'duration'];

interface Track {
  id: number;
  kbps: string;
}

interface Result {
  main: string;
  rows: { label: string; value: string }[];
}

@Component({
  selector: 'app-video-bitrate-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-bitrate-calculator.page.html',
  styleUrl: './video-bitrate-calculator.page.scss',
})
export class VideoBitrateCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('size');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((value) => ({ value, label: this.i18n.t('vbr.mode.' + value) })));
  protected readonly sizeUnits = SIZE_UNIT_IDS;
  protected readonly rateUnits = Object.keys(RATE_UNITS) as RateUnit[];
  protected readonly maxTracks = MAX_TRACKS;
  /** Pesi di supporti comuni: il testo del pulsante è quello che si scrive nei campi. */
  protected readonly presets: { size: number; unit: SizeUnit }[] = [
    { size: 700, unit: 'MiB' },
    { size: 4.7, unit: 'GB' },
    { size: 25, unit: 'GB' },
  ];

  private nextId = 1;
  protected readonly hours = signal('1');
  protected readonly minutes = signal('0');
  protected readonly seconds = signal('0');
  protected readonly videoText = signal('5000');
  protected readonly rate = signal<RateUnit>('kbps');
  protected readonly sizeText = signal('700');
  protected readonly unit = signal<SizeUnit>('MiB');
  protected readonly tracks = signal<Track[]>([{ id: 0, kbps: '128' }]);
  protected readonly overheadText = signal('2');

  private readonly duration = computed(() => toSeconds(this.field(this.hours()), this.field(this.minutes()), this.field(this.seconds())));
  private readonly video = computed(() => {
    const n = this.field(this.videoText());
    return n === null || n < 0 ? null : n * RATE_UNITS[this.rate()];
  });
  private readonly bytes = computed(() => {
    const n = this.number(this.sizeText());
    return n !== null && n > 0 && n <= 1e6 ? n * SIZE_UNITS[this.unit()] : null;
  });
  private readonly audio = computed(() => {
    const list = this.tracks().map((t) => this.field(t.kbps));
    return list.every((k): k is number => k !== null && k >= 0 && k <= 1e6) ? audioBitsPerSecond(list) : null;
  });
  private readonly overhead = computed(() => {
    const n = this.field(this.overheadText());
    return n !== null && n >= 0 && n <= MAX_OVERHEAD ? n : null;
  });

  protected readonly durationInvalid = computed(() => this.mode() !== 'duration' && this.duration() === null);
  protected readonly videoInvalid = computed(() => this.mode() !== 'bitrate' && this.video() === null);
  protected readonly sizeInvalid = computed(() => this.mode() !== 'size' && this.bytes() === null);
  protected readonly audioInvalid = computed(() => this.audio() === null);
  protected readonly overheadInvalid = computed(() => this.overhead() === null);

  protected readonly error = computed(() => {
    if (this.durationInvalid()) return this.i18n.t('vbr.err.duration');
    if (this.sizeInvalid()) return this.i18n.t('vbr.err.size');
    if (this.videoInvalid()) return this.i18n.t('vbr.err.video');
    if (this.audioInvalid()) return this.i18n.t('vbr.err.audio');
    if (this.overheadInvalid()) return this.i18n.t('vbr.err.overhead', { max: MAX_OVERHEAD });
    if (this.mode() === 'bitrate' && this.videoRoom() !== null && this.videoRoom()! < 1000) return this.i18n.t('vbr.err.noRoom');
    if (this.mode() !== 'bitrate' && this.video()! + this.audio()! <= 0) return this.i18n.t('vbr.err.zero');
    return '';
  });

  private readonly videoRoom = computed(() => {
    const b = this.bytes();
    const t = this.duration();
    const a = this.audio();
    const o = this.overhead();
    return b === null || t === null || a === null || o === null ? null : videoBitrateFor(b, t, a, o);
  });

  protected readonly result = computed<Result | null>(() => {
    if (this.error()) return null;
    const a = this.audio()!;
    const o = this.overhead()!;
    const row = (key: string, value: string) => ({ label: this.i18n.t('vbr.' + key), value });
    switch (this.mode()) {
      case 'size': {
        const v = this.video()!;
        const t = this.duration()!;
        const total = fileSize(v + a, t, o);
        return {
          main: this.sizeAuto(total, false),
          rows: [
            row('binary', this.sizeAuto(total, true)),
            row('videoPart', this.sizeAuto(fileSize(v, t, 0), false)),
            row('audioPart', this.sizeAuto(fileSize(a, t, 0), false)),
            row('overheadPart', this.sizeAuto(total - fileSize(v + a, t, 0), false)),
            row('perHour', `${this.sizeAuto(fileSize(v + a, 3600, o), false)} (${this.sizeAuto(fileSize(v + a, 3600, o), true)})`),
            row('totalRate', this.rateText(v + a)),
          ],
        };
      }
      case 'bitrate': {
        // per difetto, così il file sta nel peso chiesto
        const kbps = Math.floor(this.videoRoom()! / 1000 + 1e-6);
        return {
          main: `${this.num(kbps, 0)} kbps`,
          rows: [row('inMbps', `${this.num(kbps / 1000, 3)} Mbps`), row('audioRate', this.rateText(a)), row('totalRate', this.rateText(kbps * 1000 + a))],
        };
      }
      case 'duration': {
        const total = this.video()! + a;
        const t = durationFor(this.bytes()!, total, o);
        return {
          main: clockText(t),
          rows: [row('hoursTotal', this.num(t / 3600, 2)), row('totalRate', this.rateText(total))],
        };
      }
    }
  });

  protected readonly copyText = computed(() => {
    const r = this.result();
    if (!r) return '';
    return [`${this.i18n.t('vbr.main.' + this.mode())}: ${r.main}`, ...r.rows.map((x) => `${x.label}: ${x.value}`)].join('\n');
  });

  // --- stato condiviso ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    h: this.hours().slice(0, 10),
    m: this.minutes().slice(0, 10),
    s: this.seconds().slice(0, 10),
    video: this.videoText().slice(0, 16),
    rate: this.rate(),
    size: this.sizeText().slice(0, 16),
    unit: this.unit(),
    audio: this.tracks().map((t) => t.kbps.slice(0, 10)),
    overhead: this.overheadText().slice(0, 10),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const mode = MODES.find((m) => m === s['mode']);
    if (mode) this.mode.set(mode);
    const text = (key: string, target: { set(v: string): void }) => {
      const v = s[key];
      if (typeof v === 'string') target.set(v);
    };
    text('h', this.hours);
    text('m', this.minutes);
    text('s', this.seconds);
    text('video', this.videoText);
    text('size', this.sizeText);
    text('overhead', this.overheadText);
    this.setRate(String(s['rate']));
    this.setUnit(String(s['unit']));
    const audio = s['audio'];
    if (Array.isArray(audio)) this.tracks.set(audio.map((kbps) => ({ id: this.nextId++, kbps: String(kbps) })));
  }

  constructor() {
    this.i18n.register(VIDEO_BITRATE_CALCULATOR_DICTIONARIES);
  }

  protected setRate(value: string): void {
    const r = this.rateUnits.find((x) => x === value);
    if (r) this.rate.set(r);
  }

  protected setUnit(value: string): void {
    const u = SIZE_UNIT_IDS.find((x) => x === value);
    if (u) this.unit.set(u);
  }

  protected setPreset(size: number, unit: SizeUnit): void {
    this.sizeText.set(this.num(size, 1));
    this.unit.set(unit);
  }

  protected setTrack(id: number, kbps: string): void {
    this.tracks.update((list) => list.map((t) => (t.id === id ? { ...t, kbps } : t)));
  }

  protected addTrack(): void {
    if (this.tracks().length < MAX_TRACKS) this.tracks.update((list) => [...list, { id: this.nextId++, kbps: '128' }]);
  }

  protected removeTrack(id: number): void {
    this.tracks.update((list) => list.filter((t) => t.id !== id));
  }

  protected badTrack(kbps: string): boolean {
    const n = this.field(kbps);
    return n === null || n < 0 || n > 1e6;
  }

  protected num(n: number, decimals: number): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private number(text: string): number | null {
    return parseDecimal(text, this.i18n.lang());
  }

  /** Come `number`, ma un campo vuoto vale zero. */
  private field(text: string): number | null {
    return text.trim() === '' ? 0 : this.number(text);
  }

  private rateText(bps: number): string {
    return bps >= 1e6 ? `${this.num(bps / 1e6, 3)} Mbps` : `${this.num(bps / 1e3, 1)} kbps`;
  }

  /** Il peso nell'unità più leggibile, decimale (MB, GB, TB) o binaria (MiB, GiB, TiB). */
  private sizeAuto(bytes: number, binary: boolean): string {
    const units: SizeUnit[] = binary ? ['TiB', 'GiB', 'MiB'] : ['TB', 'GB', 'MB'];
    const unit = units.find((u) => bytes >= SIZE_UNITS[u]) ?? units[2];
    return `${this.num(bytes / SIZE_UNITS[unit], 2)} ${unit}`;
  }
}
