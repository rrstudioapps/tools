// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, WritableSignal, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrintButton, type PrintParam } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  type CutError, type CutMode, type Job, LIMITS, type Plan, SCALE, groupSheets, optimize, parseJob, toCsv,
} from './cut-list-optimizer';
import { CTO_DICTIONARIES } from './cut-list-optimizer.i18n';
import { SHARE_SCHEMA } from './cut-list-optimizer.share';

interface Shape {
  x: number;
  y: number;
  w: number;
  h: number;
  lines: { text: string; y: number }[];
}

@Component({
  selector: 'app-cut-list-optimizer',
  imports: [PrintButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cut-list-optimizer.page.html',
  styleUrl: './cut-list-optimizer.page.scss',
})
export class CutListOptimizerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly limits = LIMITS;

  protected readonly mode = signal<CutMode>('sheet');
  protected readonly modes = computed<SegmentOption<CutMode>[]>(() => [
    { value: 'sheet', label: this.i18n.t('cto.mode.sheet') },
    { value: 'bar', label: this.i18n.t('cto.mode.bar') },
  ]);
  protected readonly pieces = signal('');
  protected readonly stock = signal('');
  protected readonly kerf = signal('');
  protected readonly rotate = signal(true);

  private readonly result = signal<{ job: Job; plan: Plan } | null>(null);
  private readonly errorList = signal<CutError[]>([]);
  protected readonly errors = computed(() =>
    this.errorList().map((e) => {
      const where = this.i18n.t('cto.where.' + e.where);
      const text = this.i18n.t('cto.err.' + e.code, { max: e.code === 'lines' ? (e.where === 'pieces' ? LIMITS.pieceLines : LIMITS.stockLines) : LIMITS.pieces });
      return e.line ? this.i18n.t('cto.err.line', { where, line: e.line, text }) : `${where}: ${text}`;
    }),
  );

  protected invalid(where: CutError['where']): true | null {
    return this.errorList().some((e) => e.where === where) || null;
  }

  protected readonly view = computed(() => {
    const r = this.result();
    if (!r) return null;
    const { job, plan } = r;
    const bar = job.mode === 'bar';
    const groups = groupSheets(plan.sheets);
    let first = 1;
    const sheets = groups.map(({ sheet, count }) => {
      const stock = job.stock[sheet.stock];
      const width = stock.w;
      // le barre hanno un'altezza solo di disegno
      const height = bar ? stock.w / 14 : stock.h;
      const font = bar ? height * 0.34 : Math.max(width, height) / 40;
      const shapes: Shape[] = sheet.placements.map((p) => {
        const h = bar ? height : p.h;
        const texts = [String(p.piece + 1), bar ? this.size(p.w) : `${this.size(p.w)}×${this.size(p.h)}`];
        // le scritte si mettono solo se stanno nel pezzo; il numero è comunque nella tabella
        const fitting = texts.filter((t, i) => t.length * font * 0.62 <= p.w && (i + 1) * font * 1.15 <= h);
        const top = p.y + h / 2 - ((fitting.length - 1) * font * 1.15) / 2;
        return { x: p.x, y: p.y, w: p.w, h, lines: fitting.map((text, i) => ({ text, y: top + i * font * 1.15 })) };
      });
      const rows = sheet.placements.map((p, i) => ({
        n: i + 1,
        piece: p.piece + 1,
        label: job.pieces[p.piece].label,
        size: bar ? this.size(p.w) : `${this.size(p.w)} × ${this.size(p.h)}`,
        position: bar ? this.size(p.x) : `${this.size(p.x)}; ${this.size(p.y)}`,
        rotated: p.rotated,
      }));
      const offcuts = sheet.offcuts.map((o) => ({ x: o.x, y: o.y, w: o.w, h: bar ? height : o.h }));
      const size = bar ? this.size(stock.w) : `${this.size(stock.w)} × ${this.size(stock.h)}`;
      const name = stock.label ? `${size} (${stock.label})` : size;
      const title = this.i18n.t(count === 1 ? (bar ? 'cto.bar.one' : 'cto.sheet.one') : bar ? 'cto.bar.many' : 'cto.sheet.many', {
        from: first,
        to: first + count - 1,
        count,
        size: name,
      });
      first += count;
      return { title, width, height, font, shapes, offcuts, rows, viewBox: `0 0 ${width} ${height}` };
    });
    const waste = plan.stockArea ? (1 - plan.usedArea / plan.stockArea) * 100 : 0;
    const unplaced = plan.unplaced.map((u) => {
      const p = job.pieces[u.piece];
      const size = bar ? this.size(p.w) : `${this.size(p.w)} × ${this.size(p.h)}`;
      return this.i18n.t('cto.unplaced.' + u.reason, { piece: u.piece + 1, size: p.label ? `${size} (${p.label})` : size, count: u.count });
    });
    return {
      bar,
      sheets,
      unplaced,
      summary: plan.sheets.length
        ? this.i18n.t(bar ? 'cto.summary.bar' : 'cto.summary.sheet', {
            n: plan.sheets.length,
            pieces: plan.sheets.reduce((n, s) => n + s.placements.length, 0),
            waste: formatNumber(waste, this.i18n.lang(), 1),
          })
        : this.i18n.t('cto.summary.none'),
    };
  });

  protected readonly printParams = computed<PrintParam[]>(() => [
    { label: this.i18n.t('cto.kerf'), value: this.kerf().trim() || '0' },
    { label: this.i18n.t('cto.summary.label'), value: this.view()?.summary ?? '—' },
  ]);

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, pieces: this.pieces, stock: this.stock, kerf: this.kerf, rotate: this.rotate };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(CTO_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.reset();
  }

  /** Ogni modifica toglie il risultato: non deve restare uno schema che non corrisponde ai campi. */
  protected edit<T>(field: WritableSignal<T>, value: T): void {
    field.set(value);
    this.reset();
  }

  private reset(): void {
    this.result.set(null);
    this.errorList.set([]);
  }

  private size(centi: number): string {
    return formatNumber(centi / SCALE, this.i18n.lang(), 2);
  }

  protected calculate(): void {
    this.reset();
    const lang = this.i18n.lang();
    const parsed = parseJob(
      { mode: this.mode(), pieces: this.pieces(), stock: this.stock(), kerf: this.kerf(), rotate: this.rotate() },
      (s) => parseDecimal(s, lang),
    );
    if (!parsed.ok) {
      this.errorList.set(parsed.errors.slice(0, 8));
      return;
    }
    this.result.set({ job: parsed.job, plan: optimize(parsed.job) });
  }

  protected clear(): void {
    this.pieces.set('');
    this.stock.set('');
    this.kerf.set('');
    this.reset();
  }

  protected downloadCsv(): void {
    const r = this.result();
    if (!r) return;
    const it = this.i18n.lang() === 'it';
    const keys = r.job.mode === 'bar'
      ? ['sheet', 'stock', 'piece', 'name', 'length', 'from']
      : ['sheet', 'stock', 'piece', 'name', 'width', 'height', 'x', 'y', 'rotated'];
    const csv = toCsv(r.job, r.plan, {
      separator: it ? ';' : ',',
      header: keys.map((k) => this.i18n.t('cto.csv.' + k)),
      size: (c) => (it ? String(c / SCALE).replace('.', ',') : String(c / SCALE)),
      yes: this.i18n.t('cto.yes'),
      no: this.i18n.t('cto.no'),
    });
    saveBytes(new TextEncoder().encode('\ufeff' + csv), it ? 'elenco-tagli.csv' : 'cut-list.csv', 'text/csv;charset=utf-8');
  }
}
