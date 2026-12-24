// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { decodeText, parseCsv } from '../csv-json-converter/convert-io';
import { toCsv } from '../ics-viewer/ics-viewer';
import {
  COLORS, CSV_FIELDS, pdfReplaced, MAX_NAME, MAX_TASKS, VIEWS, buildScene, emptyTask, fromCsv, isoDay, parseHolidays, pngScale, removeTask, schedule, toCsvRows, toSvg,
  type Scene, type SceneOptions, type TaskInput, type View,
} from './gantt-chart';
import { GNT_DICTIONARIES } from './gantt-chart.i18n';
import { SHARE_SCHEMA } from './gantt-chart.share';

const MAX_FILE = 1024 * 1024;

type Row = TaskInput & { id: number };
type TextField = Exclude<keyof TaskInput, 'milestone'>;

@Component({
  selector: 'app-gantt-chart',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gantt-chart.page.html',
  styleUrl: './gantt-chart.page.scss',
})
export class GanttChartPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private nextId = 1;

  protected readonly maxName = MAX_NAME;
  protected readonly rows = signal<Row[]>([this.row()]);
  protected readonly view = signal<View>('days');
  protected readonly workdays = signal(false);
  protected readonly holidaysText = signal('');
  protected readonly fileError = signal('');
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);

  protected readonly viewOptions = computed(() => VIEWS.map((v) => ({ value: v, label: this.i18n.t('gnt.view.' + v) })));
  private readonly holidays = computed(() => parseHolidays(this.holidaysText()));
  private readonly rules = computed(() => ({ workdays: this.workdays(), holidays: this.holidays().days }));
  private readonly plan = computed(() => schedule(this.rows(), this.rules()));
  protected readonly holidayError = computed(() => (this.workdays() ? this.holidays().invalid.slice(0, 5).join(', ') : ''));
  protected readonly full = computed(() => this.rows().length >= MAX_TASKS);

  protected readonly errors = computed(() => {
    const plan = this.plan();
    const list = plan.errors.map((e) => ({ n: e.n, text: this.i18n.t('gnt.err.row', { n: e.n, msg: this.i18n.t('gnt.err.' + e.code) }) }));
    if (plan.cycle.length) list.unshift({ n: 0, text: this.i18n.t('gnt.err.cycleList', { list: plan.cycle.join(' → ') }) });
    if (plan.tooWide) list.unshift({ n: 0, text: this.i18n.t('gnt.err.tooWide') });
    return list;
  });
  protected readonly invalidRows = computed(() => new Set(this.plan().errors.map((e) => e.n)));

  protected readonly results = computed(() =>
    this.plan().tasks.map((t) => ({
      n: t.n,
      name: t.name,
      group: t.group,
      start: this.date(t.start),
      end: t.milestone ? '' : this.date(t.end),
      duration: t.milestone ? this.i18n.t('gnt.milestone') : String(t.duration),
      progress: t.progress,
      pushed: t.pushed,
    })),
  );

  private readonly sceneOptions = computed<SceneOptions>(() => ({
    view: this.view(),
    rules: this.rules(),
    months: Array.from({ length: 12 }, (_, i) => this.i18n.t('gnt.month.' + (i + 1))),
    heading: this.i18n.t('gnt.col.name'),
  }));
  protected readonly scene = computed<Scene | null>(() => {
    const plan = this.plan();
    return plan.tasks.length && !plan.tooWide ? buildScene(plan.tasks, this.sceneOptions()) : null;
  });
  protected readonly colors = COLORS;
  protected readonly points = (list: [number, number][]) => list.map((p) => p.join(',')).join(' ');

  protected readonly replaced = computed(() => pdfReplaced(this.plan().tasks.flatMap((t) => [t.name, t.group])).join(' '));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ view: this.view(), workdays: this.workdays() });

  constructor() {
    this.i18n.register(GNT_DICTIONARIES);
  }

  private row(task: TaskInput = emptyTask()): Row {
    return { ...task, id: this.nextId++ };
  }

  private date(day: number): string {
    const [y, m, d] = isoDay(day).split('-');
    return this.i18n.lang() === 'it' ? `${d}/${m}/${y}` : `${d} ${this.i18n.t('gnt.month.' + Number(m))} ${y}`;
  }

  protected restoreShared(data: ShareData): void {
    const s = data as { view?: View; workdays?: boolean };
    if (s.view) this.view.set(s.view);
    if (s.workdays !== undefined) this.workdays.set(s.workdays);
  }

  protected edit(id: number, key: TextField, value: string): void {
    this.rows.update((list) => list.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  }

  protected setMilestone(id: number, milestone: boolean): void {
    this.rows.update((list) => list.map((r) => (r.id === id ? { ...r, milestone } : r)));
  }

  protected add(): void {
    if (!this.full()) this.rows.update((list) => [...list, this.row()]);
  }

  protected remove(n: number): void {
    this.rows.update((list) => (list.length > 1 ? removeTask(list, n) : [this.row()]));
  }

  protected example(): void {
    const t = (key: string) => this.i18n.t('gnt.ex.' + key);
    const task = (over: Partial<TaskInput>) => this.row({ ...emptyTask(), ...over });
    this.rows.set([
      task({ name: t('brief'), group: t('plan'), start: '2026-03-02', duration: '3', progress: '100' }),
      task({ name: t('design'), group: t('plan'), duration: '5', progress: '60', deps: '1' }),
      task({ name: t('build'), group: t('work'), duration: '8', progress: '10', deps: '2' }),
      task({ name: t('test'), group: t('work'), duration: '4', deps: '3' }),
      task({ name: t('launch'), group: t('work'), deps: '4', milestone: true }),
    ]);
    this.fileError.set('');
  }

  protected reset(): void {
    this.rows.set([this.row()]);
    this.holidaysText.set('');
    this.view.set('days');
    this.workdays.set(false);
    this.fileError.set('');
    this.failed.set(false);
  }

  protected async importFile(file: File): Promise<void> {
    this.fileError.set('');
    if (file.size > MAX_FILE) return this.fileError.set('gnt.err.fileBig');
    try {
      const { rows } = await parseCsv(decodeText(await file.arrayBuffer()), 'auto');
      const data = fromCsv(rows);
      if (!data || !data.tasks.length) return this.fileError.set('gnt.err.csv');
      this.rows.set(data.tasks.map((t) => this.row(t)));
      if (data.dropped) this.fileError.set('gnt.err.dropped');
    } catch {
      this.fileError.set('gnt.err.csv');
    }
  }

  private fileName(ext: string): string {
    return `${this.i18n.t('gnt.file')}.${ext}`;
  }

  protected downloadCsv(): void {
    const header = CSV_FIELDS.map((f) => (f === 'n' ? 'n' : this.i18n.t('gnt.csv.' + f)));
    const text = toCsv(toCsvRows(this.rows(), this.plan().tasks, header), this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode('﻿' + text), this.fileName('csv'), 'text/csv;charset=utf-8');
  }

  protected downloadSvg(): void {
    const scene = this.scene();
    if (scene) saveBytes(new TextEncoder().encode(toSvg(scene)), this.fileName('svg'), 'image/svg+xml');
  }

  protected downloadPng(): void {
    const scene = this.scene();
    if (!scene || !this.browser) return;
    const scale = pngScale(scene.width, scene.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(scene.width * scale);
    canvas.height = Math.round(scene.height * scale);
    const ctx = canvas.getContext('2d');
    this.failed.set(!ctx);
    if (!ctx) return;
    ctx.scale(scale, scale);
    for (const s of scene.shapes) {
      ctx.fillStyle = ctx.strokeStyle = COLORS[s.role];
      if (s.kind === 'rect') ctx.fillRect(s.x, s.y, s.w, s.h);
      else if (s.kind === 'text') {
        ctx.font = `${s.bold ? 'bold ' : ''}${s.size}px Helvetica, Arial, sans-serif`;
        ctx.fillText(s.text, s.x, s.y);
      } else {
        ctx.beginPath();
        const points: [number, number][] = s.kind === 'line' ? [[s.x1, s.y1], [s.x2, s.y2]] : s.points;
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (s.kind === 'line') ctx.stroke();
        else ctx.fill();
      }
    }
    const name = this.fileName('png');
    canvas.toBlob((blob) => {
      this.failed.set(!blob);
      if (blob) saveBytes(blob, name, 'image/png');
    }, 'image/png');
  }

  protected async downloadPdf(): Promise<void> {
    const plan = this.plan();
    if (this.busy() || !this.scene()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const { buildGanttPdf } = await import('./gantt-chart-pdf');
      saveBytes(await buildGanttPdf(plan.tasks, this.sceneOptions(), this.i18n.t('gnt.chart')), this.fileName('pdf'), 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
