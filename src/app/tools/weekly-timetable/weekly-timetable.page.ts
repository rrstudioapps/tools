// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  pdfReplaced, MAX_SLOTS, MAX_SUBJECTS, MAX_TEXT, MAX_TITLE, MAX_WEEKS, PALETTE, buildIcs, buildScene, cellKey, fit, nextSlot, slotErrors, subjectAt, toSvg,
  type Slot, type Subject, type Timetable,
} from './weekly-timetable';
import { WTT_DICTIONARIES } from './weekly-timetable.i18n';
import { SHARE_SCHEMA } from './weekly-timetable.share';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DEFAULT_DAYS = [0, 1, 2, 3, 4];
const DEFAULT_WEEKS = '30';

@Component({
  selector: 'app-weekly-timetable',
  imports: [PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weekly-timetable.page.html',
  styleUrl: './weekly-timetable.page.scss',
})
export class WeeklyTimetablePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private nextId = 1;

  protected readonly allDays = ALL_DAYS;
  protected readonly colorIndexes = PALETTE.map((_, i) => i);
  protected readonly palette = PALETTE;
  protected readonly maxText = MAX_TEXT;
  protected readonly maxTitle = MAX_TITLE;
  protected readonly maxWeeks = MAX_WEEKS;

  protected readonly title = signal('');
  protected readonly days = signal<number[]>([...DEFAULT_DAYS]);
  protected readonly slots = signal<Slot[]>(this.defaultSlots());
  protected readonly subjects = signal<Subject[]>([this.newSubject(0)]);
  protected readonly cells = signal<Record<string, number>>({});
  protected readonly from = signal('');
  protected readonly weeks = signal(DEFAULT_WEEKS);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  private readonly table = computed<Timetable>(() => ({
    title: this.title(),
    days: this.days(),
    slots: this.slots(),
    subjects: this.subjects(),
    cells: this.cells(),
  }));
  protected readonly named = computed(() => this.subjects().filter((s) => s.name.trim() !== ''));
  protected readonly slotsFull = computed(() => this.slots().length >= MAX_SLOTS);
  protected readonly subjectsFull = computed(() => this.subjects().length >= MAX_SUBJECTS);
  protected readonly errors = computed(() =>
    slotErrors(this.slots()).map((e) => ({ row: e.row, text: this.i18n.t('wtt.err.row', { n: e.row, msg: this.i18n.t('wtt.err.' + e.code) }) })),
  );
  protected readonly invalidSlots = computed(() => new Set(this.errors().map((e) => e.row)));
  protected readonly ready = computed(() => this.days().length > 0 && this.slots().length > 0);

  protected readonly grid = computed(() => {
    const t = this.table();
    return t.slots.map((slot) => ({
      slot,
      cells: t.days.map((day) => {
        const subject = subjectAt(t, slot.id, day);
        return { day, subject, color: subject ? PALETTE[subject.color] : null };
      }),
    }));
  });

  private readonly ics = computed(() => {
    const weeks = /^\d{1,2}$/.test(this.weeks().trim()) ? Number(this.weeks()) : 0;
    // DTSTAMP si mette al momento del download: qui serve solo sapere se il file si può creare
    return buildIcs(this.table(), this.from(), weeks, 0) === null ? null : weeks;
  });
  protected readonly icsReady = computed(() => this.ics() !== null);

  protected readonly replaced = computed(() => pdfReplaced(this.scene().labels.map((l) => l.text)).join(' '));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const weeks = Number(this.weeks());
    return { days: this.days().join(''), ...(Number.isInteger(weeks) && weeks >= 1 && weeks <= MAX_WEEKS ? { weeks } : {}) };
  };

  constructor() {
    this.i18n.register(WTT_DICTIONARIES);
  }

  private newSubject(color: number): Subject {
    return { id: this.nextId++, name: '', teacher: '', room: '', color: color % PALETTE.length };
  }

  private defaultSlots(): Slot[] {
    const hours = [
      ['08:00', '09:00'],
      ['09:00', '10:00'],
      ['10:00', '11:00'],
      ['11:00', '11:15'],
      ['11:15', '12:15'],
      ['12:15', '13:15'],
    ];
    return hours.map(([start, end], i) => ({ id: this.nextId++, start, end, isBreak: i === 3, label: '' }));
  }

  protected restoreShared(data: ShareData): void {
    const s = data as { days?: string; weeks?: number };
    if (s.days !== undefined) this.days.set(ALL_DAYS.filter((d) => s.days!.includes(String(d))));
    if (s.weeks !== undefined) this.weeks.set(String(s.weeks));
  }

  protected toggleDay(day: number, on: boolean): void {
    this.days.update((list) => ALL_DAYS.filter((d) => (d === day ? on : list.includes(d))));
  }

  protected editSlot<K extends keyof Slot>(id: number, key: K, value: Slot[K]): void {
    this.slots.update((list) => list.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  }

  protected addSlot(): void {
    if (!this.slotsFull()) this.slots.update((list) => [...list, nextSlot(list, this.nextId++)]);
  }

  protected removeSlot(id: number): void {
    this.slots.update((list) => list.filter((s) => s.id !== id));
  }

  protected editSubject<K extends keyof Subject>(id: number, key: K, value: Subject[K]): void {
    this.subjects.update((list) => list.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  }

  protected addSubject(): void {
    if (!this.subjectsFull()) this.subjects.update((list) => [...list, this.newSubject(list.length)]);
  }

  protected removeSubject(id: number): void {
    this.subjects.update((list) => list.filter((s) => s.id !== id));
    this.cells.update((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== id)));
  }

  protected setCell(slot: number, day: number, value: string): void {
    this.cells.update((c) => ({ ...c, [cellKey(slot, day)]: Number(value) }));
  }

  protected reset(): void {
    this.title.set('');
    this.days.set([...DEFAULT_DAYS]);
    this.slots.set(this.defaultSlots());
    this.subjects.set([this.newSubject(0)]);
    this.cells.set({});
    this.from.set('');
    this.weeks.set(DEFAULT_WEEKS);
    this.failed.set(false);
  }

  private scene() {
    const names = ALL_DAYS.map((d) => this.i18n.t('wtt.day.' + (d + 1)));
    const slots = this.slots().map((s) => (s.isBreak && !s.label.trim() ? { ...s, label: this.i18n.t('wtt.break') } : s));
    return buildScene({ ...this.table(), slots }, names);
  }

  private fileName(ext: string): string {
    return `${this.i18n.t('wtt.file')}.${ext}`;
  }

  protected downloadSvg(): void {
    if (this.ready()) saveBytes(new TextEncoder().encode(toSvg(this.scene())), this.fileName('svg'), 'image/svg+xml');
  }

  protected downloadPng(): void {
    if (!this.ready() || !this.browser) return;
    const scene = this.scene();
    const canvas = document.createElement('canvas');
    canvas.width = scene.width * 2;
    canvas.height = scene.height * 2;
    const ctx = canvas.getContext('2d');
    this.failed.set(!ctx);
    if (!ctx) return;
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, scene.width, scene.height);
    ctx.strokeStyle = '#888888';
    for (const b of scene.boxes) {
      ctx.fillStyle = b.fill;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    ctx.fillStyle = '#111111';
    for (const l of scene.labels) {
      ctx.font = `${l.bold ? 'bold ' : ''}${l.size}px Helvetica, Arial, sans-serif`;
      ctx.fillText(fit(l.text, l.width, (s) => ctx.measureText(s).width), l.x, l.y);
    }
    const name = this.fileName('png');
    canvas.toBlob((blob) => {
      this.failed.set(!blob);
      if (blob) saveBytes(blob, name, 'image/png');
    }, 'image/png');
  }

  protected async downloadPdf(): Promise<void> {
    if (!this.ready() || this.busy()) return;
    const scene = this.scene();
    const name = this.fileName('pdf');
    this.busy.set(true);
    this.failed.set(false);
    try {
      const { buildTimetablePdf } = await import('./weekly-timetable-pdf');
      saveBytes(await buildTimetablePdf(scene, this.title().trim() || this.i18n.t('wtt.plan')), name, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected downloadIcs(): void {
    const weeks = this.ics();
    const text = weeks === null ? null : buildIcs(this.table(), this.from(), weeks, Date.now());
    if (text) saveBytes(new TextEncoder().encode(text), this.fileName('ics'), 'text/calendar;charset=utf-8');
  }
}
