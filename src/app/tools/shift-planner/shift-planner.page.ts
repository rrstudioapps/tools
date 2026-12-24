// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { toCsv } from '../ics-viewer/ics-viewer';
import {
  pdfReplaced, MAX_CODE, MAX_NAME, MAX_PEOPLE, MAX_REST, MAX_SHIFTS, MODES, analyse, cellKey, formatClock, formatHours, isoDay, parseDay, parsePattern, parsePeople, parseShifts,
  periodDays, rotate, weekdayIndex, type Grid, type Mode, type ShiftInput,
} from './shift-planner';
import { SHP_DICTIONARIES } from './shift-planner.i18n';
import { SHARE_SCHEMA } from './shift-planner.share';

/** Avvisi mostrati per esteso. */
const SHOWN = 30;

type Row = ShiftInput & { id: number };

@Component({
  selector: 'app-shift-planner',
  imports: [PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shift-planner.page.html',
  styleUrl: './shift-planner.page.scss',
})
export class ShiftPlannerPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private nextId = 1;

  protected readonly maxCode = MAX_CODE;
  protected readonly maxName = MAX_NAME;
  protected readonly maxPeople = MAX_PEOPLE;

  protected readonly mode = signal<Mode>('week');
  /** Vuota finché non si è nel browser: la data corrente non va nell'HTML prerenderizzato. */
  protected readonly date = signal('');
  protected readonly peopleText = signal('');
  protected readonly shiftRows = signal<Row[]>([]);
  protected readonly grid = signal<Grid>({});
  protected readonly patternText = signal('');
  protected readonly step = signal('2');
  protected readonly anchor = signal('');
  protected readonly restText = signal('');
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly modeOptions = computed(() => MODES.map((m) => ({ value: m, label: this.i18n.t('shp.mode.' + m) })));
  private readonly parsedPeople = computed(() => parsePeople(this.peopleText()));
  protected readonly people = computed(() => this.parsedPeople().people);
  private readonly parsedShifts = computed(() => parseShifts(this.shiftRows()));
  private readonly days = computed(() => periodDays(this.date(), this.mode()));
  private readonly minRest = computed<number | null>(() => {
    const text = this.restText().trim().replace(',', '.');
    const hours = /^\d{1,2}(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN;
    return hours >= 0 && hours <= MAX_REST ? Math.round(hours * 60) : null;
  });
  protected readonly restError = computed(() => this.restText().trim() !== '' && this.minRest() === null);
  private readonly summary = computed(() => analyse(this.grid(), this.people(), this.days(), this.parsedShifts().shifts, this.minRest()));
  private readonly rotationStep = computed(() => (/^\d{1,3}$/.test(this.step().trim()) ? Number(this.step()) : null));
  protected readonly stepError = computed(() => this.rotationStep() === null);
  protected readonly canRotate = computed(
    () => !this.stepError() && parsePattern(this.patternText()).length > 0 && this.people().length > 0 && this.days().length > 0,
  );

  protected readonly peopleNotes = computed(() => {
    const p = this.parsedPeople();
    return [
      ...(p.duplicates.length ? [this.i18n.t('shp.err.duplicates', { list: p.duplicates.slice(0, 5).join(', ') })] : []),
      ...(p.tooMany ? [this.i18n.t('shp.err.tooMany', { n: MAX_PEOPLE })] : []),
    ];
  });
  protected readonly shiftErrors = computed(() =>
    this.parsedShifts().errors.map((e) => this.i18n.t('shp.err.row', { n: e.row, msg: this.i18n.t('shp.err.' + e.code) })),
  );
  protected readonly invalidShifts = computed(() => new Set(this.parsedShifts().errors.map((e) => e.row)));
  protected readonly full = computed(() => this.shiftRows().length >= MAX_SHIFTS);

  protected readonly columns = computed(() =>
    this.days().map((day) => ({ day, label: this.dayLabel(day), weekend: weekdayIndex(day) > 4 })),
  );
  protected readonly table = computed(() => {
    const grid = this.grid();
    const totals = this.summary().totals;
    return this.people().map((person, i) => ({
      person,
      cells: this.days().map((day) => ({ day, value: grid[cellKey(person, day)] ?? '' })),
      total: formatHours(totals[i]?.minutes ?? 0),
      count: totals[i]?.count ?? 0,
    }));
  });

  protected readonly warnings = computed(() =>
    this.summary()
      .warnings.slice(0, SHOWN)
      .map((w) =>
        this.i18n.t('shp.warn.' + w.type, {
          person: w.person,
          day: this.dayLabel(w.day),
          previous: w.previous === undefined ? '' : this.dayLabel(w.previous),
          rest: formatHours(w.rest ?? 0),
          text: w.text ?? '',
        }),
      ),
  );
  protected readonly moreWarnings = computed(() => Math.max(0, this.summary().warnings.length - SHOWN));
  protected readonly ready = computed(() => this.people().length > 0 && this.days().length > 0);

  protected readonly replaced = computed(() => pdfReplaced([
      ...this.table().flatMap((r) => [r.person, ...r.cells.map((c) => c.value)]),
      ...[...this.parsedShifts().shifts.values()].flatMap((s) => [s.code, s.name]),
    ]).join(' '));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const rest = this.minRest();
    return { mode: this.mode(), ...(rest === null ? {} : { rest: rest / 60 }) };
  };

  constructor() {
    this.i18n.register(SHP_DICTIONARIES);
    this.shiftRows.set(this.defaultShifts());
    this.today();
  }

  private today(): void {
    if (!this.browser) return;
    const now = new Date();
    this.date.set(isoDay(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000));
  }

  private row(shift: ShiftInput): Row {
    return { ...shift, id: this.nextId++ };
  }

  private defaultShifts(): Row[] {
    const hours = [
      ['06:00', '14:00'],
      ['14:00', '22:00'],
      ['22:00', '06:00'],
    ];
    return hours.map(([start, end], i) =>
      this.row({ code: this.i18n.t(`shp.def.code.${i + 1}`), name: this.i18n.t(`shp.def.name.${i + 1}`), start, end, pause: '30' }),
    );
  }

  private dayLabel(day: number): string {
    const [, m, d] = isoDay(day).split('-');
    return `${this.i18n.t('shp.wd.' + (weekdayIndex(day) + 1))} ${this.i18n.lang() === 'it' ? `${d}/${m}` : `${m}/${d}`}`;
  }

  protected restoreShared(data: ShareData): void {
    const s = data as { mode?: Mode; rest?: number };
    if (s.mode) this.mode.set(s.mode);
    if (s.rest !== undefined) this.restText.set(this.i18n.lang() === 'it' ? String(s.rest).replace('.', ',') : String(s.rest));
  }

  protected editShift(id: number, key: keyof ShiftInput, value: string): void {
    this.shiftRows.update((list) => list.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  }

  protected addShift(): void {
    if (!this.full()) this.shiftRows.update((list) => [...list, this.row({ code: '', name: '', start: '', end: '', pause: '' })]);
  }

  protected removeShift(id: number): void {
    this.shiftRows.update((list) => list.filter((r) => r.id !== id));
  }

  protected setCell(person: string, day: number, value: string): void {
    this.grid.update((g) => ({ ...g, [cellKey(person, day)]: value }));
  }

  protected applyRotation(): void {
    const days = this.days();
    const step = this.rotationStep();
    if (!this.canRotate() || step === null) return;
    const anchor = parseDay(this.anchor()) ?? days[0];
    this.grid.update((g) => rotate(g, this.people(), days, parsePattern(this.patternText()), step, anchor));
  }

  protected clearPeriod(): void {
    const keys = new Set(this.people().flatMap((p) => this.days().map((d) => cellKey(p, d))));
    this.grid.update((g) => Object.fromEntries(Object.entries(g).filter(([k]) => !keys.has(k))));
  }

  protected reset(): void {
    this.mode.set('week');
    this.peopleText.set('');
    this.shiftRows.set(this.defaultShifts());
    this.grid.set({});
    this.patternText.set('');
    this.step.set('2');
    this.anchor.set('');
    this.restText.set('');
    this.failed.set(false);
    this.today();
  }

  private fileName(ext: string): string {
    return `${this.i18n.t('shp.file')}-${isoDay(this.days()[0])}.${ext}`;
  }

  protected downloadCsv(): void {
    if (!this.ready()) return;
    const header = [this.i18n.t('shp.person'), ...this.days().map((d) => isoDay(d)), this.i18n.t('shp.total')];
    const rows = this.table().map((r) => [r.person, ...r.cells.map((c) => (c.value.trim() === '-' ? '' : c.value)), r.total]);
    const text = toCsv([header, ...rows], this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode('﻿' + text), this.fileName('csv'), 'text/csv;charset=utf-8');
  }

  protected async downloadPdf(): Promise<void> {
    if (!this.ready() || this.busy()) return;
    const days = this.days();
    const model = {
      title: `${this.i18n.t('shp.pdf.title')} ${this.dayLabel(days[0])} - ${this.dayLabel(days[days.length - 1])} ${isoDay(days[days.length - 1]).slice(0, 4)}`,
      personHeading: this.i18n.t('shp.person'),
      totalHeading: this.i18n.t('shp.total'),
      days: days.map((d) => this.dayLabel(d).split(' ') as [string, string]),
      rows: this.table().map((r) => ({ person: r.person, cells: r.cells.map((c) => c.value), total: r.total })),
      legend: [...this.parsedShifts().shifts.values()].map((s) => `${s.code}  ${s.name}  ${formatClock(s.start)}-${formatClock(s.end)} (${formatHours(s.net)})`),
    };
    const name = this.fileName('pdf');
    this.busy.set(true);
    this.failed.set(false);
    try {
      const { buildShiftPdf } = await import('./shift-planner-pdf');
      saveBytes(await buildShiftPdf(model), name, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
