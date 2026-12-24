// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { safeFileName, saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DateError, MAX_YEAR, MIN_YEAR, OFFSETS, parseInputDate, parseTime, planChange, readDates, showDate, uniqueName, writeDates,
  formatExifDate, type PhotoDates, type Plan,
} from './photo-date-changer';
import { PDC_DICTIONARIES } from './photo-date-changer.i18n';
import { SHARE_SCHEMA } from './photo-date-changer.share';

type Mode = Plan['mode'];

const MAX_FILES = 100;
const MAX_MB = 50;
const MAX_TOTAL_MB = 300;
const MB = 1024 * 1024;
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

interface Photo {
  uid: number;
  file: File;
  name: string;
  info: PhotoDates;
}

/** Numero intero tra 0 e max («» vale 0), altrimenti null. */
const count = (text: string, max: number) => (/^\d{0,5}$/.test(text.trim()) && Number(text) <= max ? Number(text) : null);

@Component({
  selector: 'app-photo-date-changer',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-date-changer.page.html',
  styleUrl: './photo-date-changer.page.scss',
})
export class PhotoDateChangerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxFiles = MAX_FILES;
  protected readonly offsets = OFFSETS;

  protected readonly mode = signal<Mode>('set');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['set', 'shift', 'name'] as const).map((value) => ({ value, label: this.i18n.t('pdc.mode.' + value) })),
  );
  protected readonly date = signal('');
  protected readonly sign = signal<'plus' | 'minus'>('plus');
  protected readonly days = signal('0');
  protected readonly hours = signal('1');
  protected readonly minutes = signal('0');
  protected readonly time = signal('12:00');
  protected readonly offset = signal('keep');

  protected readonly photos = signal<Photo[]>([]);
  protected readonly problems = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly status = signal('');

  /** Il piano scelto, o la chiave del messaggio che spiega cosa manca. */
  private readonly plan = computed<Plan | string>(() => {
    const mode = this.mode();
    if (mode === 'set') {
      const date = parseInputDate(this.date());
      return date ? { mode, date } : 'pdc.err.date';
    }
    if (mode === 'name') {
      const time = parseTime(this.time());
      return time ? { mode, time } : 'pdc.err.time';
    }
    const d = count(this.days(), 36500);
    const h = count(this.hours(), 9999);
    const m = count(this.minutes(), 9999);
    if (d === null || h === null || m === null) return 'pdc.err.shift';
    const seconds = (d * 86400 + h * 3600 + m * 60) * (this.sign() === 'minus' ? -1 : 1);
    return seconds !== 0 || this.offset() !== 'keep' ? { mode, seconds } : 'pdc.err.shift';
  });
  protected readonly error = computed(() => {
    const p = this.plan();
    // il campo data ancora vuoto non è un errore finché non ci sono foto
    if (typeof p !== 'string' || (p === 'pdc.err.date' && !this.date() && this.photos().length === 0)) return '';
    return this.i18n.t(p, { min: MIN_YEAR, max: MAX_YEAR });
  });

  protected readonly rows = computed(() => {
    const plan = this.plan();
    const offset = this.offset() === 'keep' ? null : this.offset();
    return this.photos().map((p) => {
      const old = p.info.original || p.info.modified || p.info.digitized;
      let next = '';
      let skip = '';
      if (typeof plan !== 'string') {
        const r = planChange(p.info, p.name, plan, offset);
        if ('skip' in r) skip = this.i18n.t('pdc.skip.' + r.skip);
        else next = `${showDate(formatExifDate(r.date))}${offset ? ' ' + offset : ''}`;
      }
      return { uid: p.uid, name: p.name, old: old ? showDate(old) : '', next, skip, other: p.info.otherDates };
    });
  });
  protected readonly ready = computed(() => this.rows().filter((r) => r.next).length);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    sign: this.sign(),
    days: count(this.days(), 36500) ?? 0,
    hours: count(this.hours(), 9999) ?? 0,
    minutes: count(this.minutes(), 9999) ?? 0,
    offset: this.offset(),
    time: this.time(),
  });

  private nextUid = 0;
  /** Cambia a ogni «Svuota» e all'uscita: un lavoro in corso si ferma. */
  private run = 0;

  constructor() {
    this.i18n.register(PDC_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.run++);
  }

  protected restoreShared(d: ShareData): void {
    if (typeof d['mode'] === 'string') this.mode.set(d['mode'] as Mode);
    if (typeof d['sign'] === 'string') this.sign.set(d['sign'] as 'plus' | 'minus');
    for (const k of ['days', 'hours', 'minutes'] as const) if (typeof d[k] === 'number') this[k].set(String(d[k]));
    if (typeof d['offset'] === 'string') this.offset.set(d['offset']);
    if (typeof d['time'] === 'string') this.time.set(d['time']);
  }

  protected async addFiles(files: File[]): Promise<void> {
    if (this.busy()) return;
    const run = this.run;
    this.busy.set(true);
    this.status.set(this.i18n.t('pdc.loading'));
    const problems: string[] = [];
    let total = this.photos().reduce((s, p) => s + p.file.size, 0);
    let n = this.photos().length;
    for (const file of files) {
      const name = file.name;
      if (file.size > MAX_MB * MB) {
        problems.push(this.i18n.t('pdc.file.large', { name, mb: MAX_MB }));
        continue;
      }
      if (n >= MAX_FILES || total + file.size > MAX_TOTAL_MB * MB) {
        problems.push(this.i18n.t('pdc.limit', { n: MAX_FILES, mb: MAX_TOTAL_MB }));
        break;
      }
      try {
        const info = readDates(new Uint8Array(await file.arrayBuffer()));
        if (run !== this.run) return;
        this.photos.update((list) => [...list, { uid: this.nextUid++, file, name, info }]);
        total += file.size;
        n++;
      } catch (e) {
        problems.push(this.fileProblem(name, e));
      }
      await pause();
      if (run !== this.run) return;
    }
    this.problems.set(problems);
    this.status.set('');
    this.busy.set(false);
  }

  private fileProblem(name: string, e: unknown): string {
    return this.i18n.t('pdc.file.' + (e instanceof DateError ? e.code : 'read'), { name });
  }

  protected remove(uid: number): void {
    this.photos.update((list) => list.filter((p) => p.uid !== uid));
    this.status.set('');
  }

  protected clear(): void {
    this.run++;
    this.photos.set([]);
    this.problems.set([]);
    this.status.set('');
    this.busy.set(false);
  }

  protected async apply(): Promise<void> {
    const plan = this.plan();
    if (this.busy() || typeof plan === 'string' || this.ready() === 0) return;
    const offset = this.offset() === 'keep' ? null : this.offset();
    const list = this.photos();
    const run = this.run;
    this.busy.set(true);
    this.problems.set([]);
    const done: { name: string; bytes: Uint8Array; mtime: Date }[] = [];
    const failed: string[] = [];
    let skipped = 0;
    for (const [i, p] of list.entries()) {
      this.status.set(this.i18n.t('pdc.busy', { i: i + 1, n: list.length }));
      const r = planChange(p.info, p.name, plan, offset);
      if ('skip' in r) {
        skipped++;
        continue;
      }
      try {
        const bytes = writeDates(new Uint8Array(await p.file.arrayBuffer()), r.change);
        const { y, mo, d, h, mi, s } = r.date;
        // lo ZIP conserva solo le date dal 1980 al 2099
        const mtime = y >= 1980 && y <= 2099 ? new Date(y, mo - 1, d, h, mi, s) : new Date();
        done.push({ name: safeFileName(p.name, 'photo.jpg'), bytes, mtime });
      } catch (e) {
        failed.push(this.fileProblem(p.name, e));
      }
      await pause();
      if (run !== this.run) return;
    }
    try {
      if (list.length === 1 && done.length === 1) saveBytes(done[0].bytes, done[0].name, 'image/jpeg');
      else if (done.length > 0) await this.saveZip(done, run);
      if (run !== this.run) return;
      this.status.set(this.i18n.t('pdc.done', { n: done.length, skipped }));
    } catch {
      failed.push(this.i18n.t('pdc.err.zip'));
      this.status.set('');
    }
    this.problems.set(failed);
    this.busy.set(false);
  }

  private async saveZip(done: { name: string; bytes: Uint8Array; mtime: Date }[], run: number): Promise<void> {
    const { zipSync } = await import('fflate');
    if (run !== this.run) return;
    const used = new Set<string>();
    const files: Record<string, [Uint8Array, { mtime: Date }]> = {};
    for (const f of done) files[uniqueName(f.name, used)] = [f.bytes, { mtime: f.mtime }];
    // i JPEG sono già compressi
    saveBytes(zipSync(files, { level: 0 }), this.i18n.lang() === 'en' ? 'photos-new-date.zip' : 'foto-con-nuova-data.zip', 'application/zip');
  }
}
