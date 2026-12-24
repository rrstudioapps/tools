// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { loadJsBarcode } from '../barcode-generator/barcode-render';
import { decodeText, parseCsv } from '../csv-json-converter/convert-io';
import {
  APPROX_METRICS, MAX_COPIES, MAX_FONT, MAX_INPUT, MAX_LABELS, MAX_OFFSET, MIN_FONT, MM_PER_PT, PAGES, TEMPLATES, TEMPLATE_IDS,
  headerNames, labelOrigin, labelsFromRows, layoutLabel, parseList, placeLabels, validateSheet,
  type Align, type Bars, type CodeType, type ListMode, type Metrics, type PageId, type Sheet, type Style, type TemplateId,
} from './label-sheet';
import { buildLabelPdf, loadMetrics } from './label-sheet-pdf';
import { LBS_DICTIONARIES } from './label-sheet.i18n';
import { SHARE_SCHEMA } from './label-sheet.share';

const DIMENSIONS = ['cols', 'rows', 'w', 'h', 'left', 'top', 'gapX', 'gapY'] as const;
type Dimension = (typeof DIMENSIONS)[number];

const asStrings = (s: Sheet, decimal: ',' | '.'): Record<Dimension, string> =>
  Object.fromEntries(DIMENSIONS.map((k) => [k, String(s[k]).replace('.', decimal)])) as Record<Dimension, string>;

@Component({
  selector: 'app-label-sheet',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './label-sheet.page.html',
  styleUrl: './label-sheet.page.scss',
})
export class LabelSheetPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<ListMode>('lines');
  protected readonly list = signal('');
  protected readonly csvText = signal('');
  protected readonly textModel = signal('');
  protected readonly codeColumn = signal('');
  private readonly csvRows = signal<string[][]>([]);

  protected readonly template = signal<TemplateId>('a4-24');
  protected readonly page = signal<PageId>('a4');
  protected readonly custom = signal<Record<Dimension, string>>(asStrings(TEMPLATES['a4-24'], ','));
  protected readonly code = signal<CodeType>('none');
  protected readonly align = signal<Align>('left');
  protected readonly boldFirst = signal(true);
  protected readonly outline = signal(false);
  protected readonly fontSize = signal(10);
  protected readonly padding = signal(3);
  protected readonly copies = signal(1);
  protected readonly skip = signal(0);
  protected readonly offsetX = signal(0);
  protected readonly offsetY = signal(0);

  private readonly metrics = signal<Metrics>(APPROX_METRICS);
  private readonly bars = signal<Bars | null>(null);
  private readonly shownSheet = signal(0);
  protected readonly busy = signal(false);
  protected readonly failure = signal('');
  private alive = true;
  private csvRun = 0;

  protected readonly templateIds = TEMPLATE_IDS;
  protected readonly dimensions = DIMENSIONS;
  protected readonly codes: readonly CodeType[] = ['none', 'qr', 'code128', 'ean13'];
  protected readonly limits = { MIN_FONT, MAX_FONT, MAX_COPIES, MAX_OFFSET, MAX_LABELS };

  protected readonly modes = computed<SegmentOption<ListMode>[]>(() => [
    { value: 'lines', label: this.i18n.t('lbs.mode.lines') },
    { value: 'blocks', label: this.i18n.t('lbs.mode.blocks') },
    { value: 'csv', label: this.i18n.t('lbs.mode.csv') },
  ]);
  protected readonly aligns = computed<SegmentOption<Align>[]>(() => [
    { value: 'left', label: this.i18n.t('lbs.align.left') },
    { value: 'center', label: this.i18n.t('lbs.align.center') },
  ]);

  protected readonly sheet = computed<Sheet>(() => {
    const id = this.template();
    if (id !== 'custom') return TEMPLATES[id];
    const c = this.custom();
    const lang = this.i18n.lang();
    const n = (k: Dimension) => parseDecimal(c[k], lang) ?? Number.NaN;
    return { page: this.page(), cols: n('cols'), rows: n('rows'), w: n('w'), h: n('h'), left: n('left'), top: n('top'), gapX: n('gapX'), gapY: n('gapY') };
  });
  protected readonly sheetErrors = computed(() => validateSheet(this.sheet()));
  protected readonly perSheet = computed(() => (this.sheetErrors().length ? 0 : this.sheet().cols * this.sheet().rows));

  protected readonly tooLong = computed(() => (this.mode() === 'csv' ? this.csvText() : this.list()).length > MAX_INPUT);
  protected readonly headers = computed(() => {
    const first = this.csvRows()[0];
    return first ? headerNames(first, this.i18n.t('lbs.column')) : [];
  });
  private readonly labels = computed(() => {
    if (this.tooLong()) return [];
    const mode = this.mode();
    if (mode !== 'csv') return parseList(this.list(), mode);
    const headers = this.headers();
    const column = headers.includes(this.codeColumn()) ? this.codeColumn() : (headers[0] ?? '');
    return labelsFromRows(headers, this.csvRows().slice(1), this.textModel(), column);
  });
  protected readonly plan = computed(() =>
    this.sheetErrors().length ? { placed: [], sheets: 0, tooMany: false } : placeLabels(this.labels(), this.sheet(), this.skip(), this.copies()),
  );

  private readonly style = computed<Style>(() => ({
    fontSize: this.fontSize(),
    align: this.align(),
    boldFirst: this.boldFirst(),
    padding: this.padding(),
    code: this.code(),
  }));
  /** Impaginazione di tutte le etichette: serve agli avvisi e all'anteprima. */
  private readonly layouts = computed(() => {
    const sheet = this.sheet();
    const style = this.style();
    const metrics = this.metrics();
    const bars = this.bars();
    return this.plan().placed.map((p) => ({ p, layout: layoutLabel(p.label, sheet, style, metrics, bars) }));
  });
  protected readonly warnings = computed(() => {
    const all = this.layouts();
    const count = (k: 'cut' | 'badCode' | 'smallCode') => all.filter((x) => x.layout[k]).length;
    return { cut: count('cut'), badCode: count('badCode'), smallCode: count('smallCode') };
  });

  protected readonly current = computed(() => Math.min(this.shownSheet(), Math.max(0, this.plan().sheets - 1)));
  protected readonly preview = computed(() => {
    if (this.sheetErrors().length) return null;
    const sheet = this.sheet();
    const { w, h } = PAGES[sheet.page];
    const cells = Array.from({ length: sheet.cols * sheet.rows }, (_, i) => labelOrigin(sheet, i % sheet.cols, Math.floor(i / sheet.cols), this.offsetX(), this.offsetY()));
    const labels = this.layouts()
      .filter((x) => x.p.sheet === this.current())
      .map(({ p, layout }) => ({
        origin: labelOrigin(sheet, p.col, p.row, this.offsetX(), this.offsetY()),
        path: layout.rects.map((r) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}z`).join(''),
        // il corpo in punti diventa mm, l'unità del viewBox
        lines: layout.lines.map((l) => ({ ...l, mm: l.size * MM_PER_PT })),
      }));
    return { w, h, sheet, cells, labels };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    template: this.template(),
    page: this.page(),
    ...(this.template() === 'custom' ? this.custom() : {}),
    mode: this.mode(),
    code: this.code(),
    align: this.align(),
    bold: this.boldFirst(),
    outline: this.outline(),
    size: this.fontSize(),
    padding: this.padding(),
    copies: this.copies(),
    skip: this.skip(),
    offsetX: this.offsetX(),
    offsetY: this.offsetY(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['template'] === 'string' && (TEMPLATE_IDS as readonly string[]).includes(s['template'])) this.template.set(s['template'] as TemplateId);
    if (s['page'] === 'a4' || s['page'] === 'letter') this.page.set(s['page']);
    for (const k of DIMENSIONS) {
      const v = s[k];
      if (typeof v === 'string') this.setDimension(k, v);
    }
    if (s['mode'] === 'lines' || s['mode'] === 'blocks' || s['mode'] === 'csv') this.mode.set(s['mode']);
    if (typeof s['code'] === 'string') this.setCode(s['code'] as CodeType);
    if (s['align'] === 'left' || s['align'] === 'center') this.align.set(s['align']);
    if (typeof s['bold'] === 'boolean') this.boldFirst.set(s['bold']);
    if (typeof s['outline'] === 'boolean') this.outline.set(s['outline']);
    const numbers = [['size', this.fontSize], ['padding', this.padding], ['copies', this.copies], ['skip', this.skip], ['offsetX', this.offsetX], ['offsetY', this.offsetY]] as const;
    for (const [key, target] of numbers) {
      const v = s[key];
      if (typeof v === 'number') target.set(v);
    }
  }

  constructor() {
    this.i18n.register(LBS_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => (this.alive = false));
    afterNextRender(async () => {
      const metrics = await loadMetrics();
      if (this.alive) this.metrics.set(metrics);
    });
  }

  protected setTemplate(value: string): void {
    const id = value as TemplateId;
    // passando alle misure proprie si parte da quelle del modello in uso
    if (id === 'custom' && this.template() !== 'custom') {
      const from = this.sheet();
      this.page.set(from.page);
      this.custom.set(asStrings(from, this.i18n.lang() === 'it' ? ',' : '.'));
    }
    this.template.set(id);
  }

  protected setDimension(key: Dimension, value: string): void {
    this.custom.update((c) => ({ ...c, [key]: value }));
  }

  protected setPage(value: string): void {
    this.page.set(value as PageId);
  }

  protected setCode(value: CodeType): void {
    this.code.set(value);
    if (value === 'code128' || value === 'ean13') void this.loadBars();
  }

  /** Valore di un campo numerico (sempre col punto), tenuto nei limiti; vuoto o non valido = valore di ripiego. */
  protected number(value: string, min: number, max: number, fallback: number): number {
    const n = value.trim() === '' ? Number.NaN : Number(value);
    return !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
  }

  private async loadBars(): Promise<void> {
    if (this.bars() || typeof document === 'undefined') return;
    const JsBarcode = await loadJsBarcode();
    if (!this.alive) return;
    this.bars.set((value, format) => {
      // con un oggetto semplice jsbarcode restituisce i moduli senza disegnare
      const target: { encodings?: { data: string }[] } = {};
      JsBarcode(target, value, { format });
      // gli spazi vuoti ai lati (riservati alle cifre di EAN) si tolgono: la zona chiara la mette l'impaginazione
      return (target.encodings ?? []).map((e) => e.data).join('').replace(/^0+|0+$/g, '');
    });
  }

  protected setCsv(text: string): void {
    this.csvText.set(text);
    this.failure.set('');
    const run = ++this.csvRun;
    if (text.length > MAX_INPUT || text.trim() === '') {
      this.csvRows.set([]);
      return;
    }
    void parseCsv(text, 'auto').then(({ rows }) => {
      if (this.alive && run === this.csvRun) this.csvRows.set(rows);
    });
  }

  protected async openFile(file: File): Promise<void> {
    if (file.size > MAX_INPUT) {
      this.failure.set(this.i18n.t('lbs.err.tooLong'));
      return;
    }
    const text = decodeText(await file.arrayBuffer());
    if (!this.alive) return;
    this.mode.set('csv');
    this.setCsv(text);
  }

  protected move(step: number): void {
    this.shownSheet.set(Math.max(0, this.current() + step));
  }

  protected clear(): void {
    this.list.set('');
    this.setCsv('');
    this.textModel.set('');
    this.codeColumn.set('');
    this.shownSheet.set(0);
  }

  protected async download(): Promise<void> {
    const placed = this.plan().placed;
    if (!placed.length || this.busy()) return;
    this.busy.set(true);
    this.failure.set('');
    try {
      if (this.code() === 'code128' || this.code() === 'ean13') await this.loadBars();
      const bytes = await buildLabelPdf(
        placed,
        { sheet: this.sheet(), style: this.style(), offsetX: this.offsetX(), offsetY: this.offsetY(), outline: this.outline() },
        this.bars(),
      );
      if (this.alive) saveBytes(bytes, this.i18n.lang() === 'it' ? 'etichette.pdf' : 'labels.pdf', 'application/pdf');
    } catch {
      this.failure.set(this.i18n.t('lbs.err.pdf'));
    } finally {
      this.busy.set(false);
    }
  }
}
