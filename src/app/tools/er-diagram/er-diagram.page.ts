// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { pngSize } from '../org-chart/org-chart';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import { LIMITS, autoLayout, canvasSize, parseSchema, schemaSvg, type Box, type Point } from './er-diagram';
import { ERD_DICTIONARIES } from './er-diagram.i18n';
import { SHARE_SCHEMA } from './er-diagram.share';

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

@Component({
  selector: 'app-er-diagram',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './er-diagram.page.html',
  styleUrl: './er-diagram.page.scss',
})
export class ErDiagramPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxText = LIMITS.text;
  protected readonly sql = signal('');
  protected readonly zoom = signal('1');
  protected readonly zooms: SegmentOption<string>[] = [
    { value: '0.5', label: '50%' },
    { value: '0.75', label: '75%' },
    { value: '1', label: '100%' },
  ];
  protected readonly pngFailed = signal(false);
  /** Tabelle spostate a mano, per chiave. */
  private readonly moved = signal<Record<string, Point>>({});
  private drag: { key: string; pointer: number; from: Point; at: Point } | null = null;

  protected readonly schema = computed(() => parseSchema(this.sql()));
  private readonly initial = computed(() => autoLayout(this.schema()));
  protected readonly boxes = computed<Box[]>(() => {
    const moved = this.moved();
    return this.initial().map((b) => (moved[b.key] ? { ...b, ...moved[b.key] } : b));
  });
  protected readonly drawing = computed(() => {
    if (!this.schema().tables.length) return null;
    const svg = schemaSvg(this.schema(), this.boxes());
    // anteprima come immagine: il testo dell'utente non diventa mai markup della pagina
    return { svg, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), ...canvasSize(this.boxes()) };
  });
  protected readonly handles = computed(() => {
    const names = new Map(this.schema().tables.map((t) => [t.key, t.name]));
    const z = +this.zoom();
    return this.boxes().map((b) => ({ key: b.key, name: names.get(b.key)!, left: b.x * z, top: b.y * z, width: b.width * z, height: b.height * z }));
  });
  protected readonly notes = computed(() =>
    this.schema().notes.map((n) => this.i18n.t('erd.note', { line: n.line, what: this.i18n.t('erd.note.' + n.code), text: n.text })),
  );
  protected readonly textual = computed(() => {
    const { tables, relations } = this.schema();
    const names = new Map(tables.map((t) => [t.key, t.name]));
    return {
      tables: tables.map((t) => ({
        name: t.name,
        columns: t.columns
          .map((c) => `${c.name} ${c.type} (${this.i18n.t(c.notNull ? 'erd.notnull' : 'erd.nullable')}${t.primary.includes(c.name) ? ', PK' : ''})`)
          .join('; '),
      })),
      relations: relations.map((r) =>
        this.i18n.t('erd.relation', {
          from: names.get(r.from)!,
          columns: r.columns.join(', '),
          to: names.get(r.to)!,
          refColumns: r.refColumns.join(', '),
          parent: r.parent,
          child: r.child,
        }),
      ),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ sql: this.sql() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['sql'] === 'string') this.sql.set(data['sql']);
  }

  constructor() {
    this.i18n.register(ERD_DICTIONARIES);
  }

  protected example(): void {
    this.moved.set({});
    this.sql.set(this.i18n.t('erd.example'));
  }

  protected clear(): void {
    this.sql.set('');
    this.moved.set({});
    this.pngFailed.set(false);
  }

  protected reset(): void {
    this.moved.set({});
  }

  private moveTo(key: string, x: number, y: number): void {
    const clamp = (v: number) => Math.round(Math.min(20_000, Math.max(0, v)));
    this.moved.update((m) => ({ ...m, [key]: { x: clamp(x), y: clamp(y) } }));
  }

  protected onKey(event: KeyboardEvent, key: string): void {
    const arrow = ARROWS[event.key];
    const box = this.boxes().find((b) => b.key === key);
    if (!arrow || !box || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const step = event.shiftKey ? 50 : 10;
    this.moveTo(key, box.x + arrow[0] * step, box.y + arrow[1] * step);
  }

  protected dragStart(event: PointerEvent, key: string): void {
    const box = this.boxes().find((b) => b.key === key);
    if (!box || event.button !== 0) return;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    this.drag = { key, pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, at: { x: box.x, y: box.y } };
  }

  protected dragMove(event: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== event.pointerId) return;
    const z = +this.zoom();
    this.moveTo(d.key, d.at.x + (event.clientX - d.from.x) / z, d.at.y + (event.clientY - d.from.y) / z);
  }

  protected dragEnd(): void {
    this.drag = null;
  }

  protected downloadSvg(): void {
    const d = this.drawing();
    if (d) saveBytes(new TextEncoder().encode(d.svg), this.i18n.t('erd.file') + '.svg', 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    const d = this.drawing();
    if (!d || !this.isBrowser) return;
    const name = this.i18n.t('erd.file') + '.png';
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(d.svg, pngSize(d.width, d.height), 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }
}
