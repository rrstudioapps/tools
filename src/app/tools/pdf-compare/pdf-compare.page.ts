// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, signal, untracked, viewChild,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import type { Row } from '../text-diff/diff-core';
import { PCM_DICTIONARIES } from './pdf-compare.i18n';
import { SHARE_SCHEMA } from './pdf-compare.share';
import { closeSource, loadSource, renderPair, type LoadError, type Source } from './pdf-compare-read';
import {
  ALIGNS, THRESHOLDS, VIEWS, alignPages, buildReport, diffPixels, formatPercent, pairStatus, textDiff,
  type Align, type Pair, type Status, type View,
} from './pdf-compare';

type Side = 'a' | 'b';

/** Lato lungo (px) delle pagine nella verifica veloce e nella vista di dettaglio. */
const SCAN_SIDE = 500;
const DETAIL_SIDE = 1400;
/** La verifica usa la sensibilità più alta: a contenuto uguale il disegno è identico. */
const SCAN_THRESHOLD = THRESHOLDS[0];

interface Slot {
  source: Source | null;
  loading: boolean;
  error: LoadError | null;
}
const EMPTY: Slot = { source: null, loading: false, error: null };

interface Item {
  index: number;
  pair: Pair;
  status: Status;
  label: string;
}

@Component({
  selector: 'app-pdf-compare',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-compare.page.html',
  styleUrl: './pdf-compare.page.scss',
})
export class PdfComparePage implements OnDestroy {
  protected readonly i18n = inject(I18nService);

  protected readonly sides: readonly Side[] = ['a', 'b'];
  protected readonly thresholds = THRESHOLDS;
  protected readonly slots = { a: signal<Slot>(EMPTY), b: signal<Slot>(EMPTY) };

  protected readonly align = signal<Align>('auto');
  protected readonly view = signal<View>('diff');
  protected readonly threshold = signal<number>(32);
  protected readonly ignoreCase = signal(false);
  protected readonly onlyChanged = signal(false);
  protected readonly opacity = signal(50);
  private readonly picked = signal(0);

  /** Esito del confronto visivo, per chiave «a-b». */
  private readonly visual = signal<ReadonlyMap<string, boolean>>(new Map());
  protected readonly progress = signal<{ done: number; total: number } | null>(null);
  protected readonly percent = signal('');
  protected readonly renderFailed = signal(false);

  private readonly main = viewChild<ElementRef<HTMLCanvasElement>>('main');
  private readonly other = viewChild<ElementRef<HTMLCanvasElement>>('other');
  private readonly turns = { a: 0, b: 0 };
  private scanTurn = 0;
  private drawTurn = 0;
  /** Ultima coppia disegnata: sensibilità, vista e trasparenza non richiedono di ridisegnare le pagine. */
  private rendered: { key: string; img: Awaited<ReturnType<typeof renderPair>> } | null = null;

  protected readonly ready = computed(() => !!this.slots.a().source && !!this.slots.b().source);

  protected readonly noText = computed(() => {
    const a = this.slots.a().source;
    const b = this.slots.b().source;
    return !!a && !!b && [...a.texts, ...b.texts].every((p) => p.length === 0);
  });

  private readonly pairs = computed<Pair[]>(() => {
    const a = this.slots.a().source;
    const b = this.slots.b().source;
    return a && b ? alignPages(a.texts, b.texts, this.align()) : [];
  });

  private readonly textSame = computed(() => {
    const a = this.slots.a().source;
    const b = this.slots.b().source;
    const ignoreCase = this.ignoreCase();
    return this.pairs().map((p) => p.a !== null && p.b !== null && textDiff(a!.texts[p.a], b!.texts[p.b], ignoreCase).stats.identical);
  });

  private readonly statuses = computed<Status[]>(() => {
    const visual = this.visual();
    const same = this.textSame();
    return this.pairs().map((p, i) => pairStatus(p, same[i], visual.get(`${p.a}-${p.b}`)));
  });

  protected readonly items = computed<Item[]>(() => {
    const statuses = this.statuses();
    return this.pairs()
      .map((pair, index) => ({ index, pair, status: statuses[index], label: this.label(pair) }))
      .filter((r) => !this.onlyChanged() || r.status !== 'same');
  });

  protected readonly counts = computed(() => {
    const c = { added: 0, removed: 0, text: 0, visual: 0, same: 0, pending: 0 };
    for (const s of this.statuses()) c[s]++;
    return c;
  });

  protected readonly identical = computed(() => {
    const s = this.statuses();
    return s.length > 0 && s.every((x) => x === 'same');
  });

  /** La pagina aperta: quella scelta se è ancora in elenco, altrimenti la prima dell'elenco. */
  protected readonly current = computed<Item | null>(() => {
    const items = this.items();
    return items.find((r) => r.index === this.picked()) ?? items[0] ?? null;
  });
  private readonly currentKey = computed(() => {
    const p = this.current()?.pair;
    return p ? `${p.a}-${p.b}` : '';
  });

  protected readonly rows = computed<Row[]>(() => {
    const p = this.current()?.pair;
    const a = this.slots.a().source;
    const b = this.slots.b().source;
    if (!p || !a || !b) return [];
    return textDiff(p.a === null ? [] : a.texts[p.a], p.b === null ? [] : b.texts[p.b], this.ignoreCase()).rows.filter((r) => r.kind !== 'eq');
  });

  protected readonly viewOptions = computed(() => VIEWS.map((v) => ({ value: v, label: this.i18n.t('pcm.view.' + v) })));
  protected readonly alignOptions = computed(() => ALIGNS.map((v) => ({ value: v, label: this.i18n.t('pcm.align.' + v) })));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    view: this.view(),
    align: this.align(),
    threshold: String(this.threshold()),
    ignoreCase: this.ignoreCase(),
  });

  constructor() {
    this.i18n.register(PCM_DICTIONARIES);
    // verifica visiva di tutte le coppie quando cambiano i file o l'abbinamento
    effect(() => {
      const pairs = this.pairs();
      untracked(() => void this.scan(pairs));
    });
    effect(() => {
      const canvas = this.main()?.nativeElement;
      const other = this.other()?.nativeElement;
      this.currentKey();
      this.view();
      this.threshold();
      this.opacity();
      this.slots.a();
      this.slots.b();
      untracked(() => void this.draw(canvas, other));
    });
  }

  ngOnDestroy(): void {
    this.scanTurn++;
    this.drawTurn++;
    for (const side of this.sides) {
      this.turns[side]++;
      closeSource(this.slots[side]().source);
    }
  }

  protected async pick(side: Side, file: File): Promise<void> {
    const turn = ++this.turns[side];
    const stale = () => turn !== this.turns[side];
    this.replace(side, { source: null, loading: true, error: null });
    const result = await loadSource(file, stale);
    if (!result || stale()) {
      if (result && 'doc' in result) closeSource(result);
      return;
    }
    this.replace(side, 'error' in result ? { source: null, loading: false, error: result.error } : { source: result, loading: false, error: null });
  }

  protected swap(): void {
    const a = this.slots.a();
    const b = this.slots.b();
    if (a.loading || b.loading) return;
    this.stopRendering();
    this.visual.set(new Map());
    this.slots.a.set(b);
    this.slots.b.set(a);
    this.picked.set(0);
  }

  protected clear(): void {
    for (const side of this.sides) {
      this.turns[side]++;
      this.replace(side, EMPTY);
    }
  }

  protected info(source: Source): string {
    return this.i18n.t('pcm.info', { name: source.name, pages: source.doc.numPages });
  }

  protected select(index: number): void {
    this.picked.set(index);
  }

  protected step(delta: number): void {
    const items = this.items();
    const at = items.findIndex((r) => r.index === this.current()?.index);
    const next = items[at + delta];
    if (next) this.picked.set(next.index);
  }

  protected canStep(delta: number): boolean {
    const items = this.items();
    return !!items[items.findIndex((r) => r.index === this.current()?.index) + delta];
  }

  protected setAlign(value: Align): void {
    this.align.set(value);
    this.picked.set(0);
  }

  protected setThreshold(value: string): void {
    this.threshold.set(Number(value));
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['view'] === 'string') this.view.set(data['view'] as View);
    if (typeof data['align'] === 'string') this.setAlign(data['align'] as Align);
    if (typeof data['threshold'] === 'string') this.setThreshold(data['threshold']);
    if (typeof data['ignoreCase'] === 'boolean') this.ignoreCase.set(data['ignoreCase']);
  }

  protected downloadReport(): void {
    const a = this.slots.a().source;
    const b = this.slots.b().source;
    if (!a || !b) return;
    const report = buildReport(
      this.pairs(), a.texts, b.texts, this.statuses(), this.ignoreCase(),
      (pair, status) => `${this.label(pair)}: ${this.i18n.t('pcm.status.' + status)}`,
      this.i18n.t('pcm.identical'),
    );
    saveBytes(new TextEncoder().encode(report), this.i18n.t('pcm.report.file') + '.txt', 'text/plain;charset=utf-8');
  }

  protected downloadPng(): void {
    const canvas = this.main()?.nativeElement;
    const item = this.current();
    if (!canvas || !item) return;
    const name = `${this.i18n.t('pcm.png.file')}-${(item.pair.b ?? item.pair.a ?? 0) + 1}.png`;
    canvas.toBlob((blob) => blob && saveBytes(blob, name, 'image/png'), 'image/png');
  }

  private replace(side: Side, slot: Slot): void {
    const old = this.slots[side]().source;
    this.stopRendering();
    this.visual.set(new Map());
    this.picked.set(0);
    this.slots[side].set(slot);
    if (old && old !== slot.source) closeSource(old);
  }

  /** Ferma subito verifica e disegno: i documenti stanno per cambiare. */
  private stopRendering(): void {
    this.scanTurn++;
    this.drawTurn++;
    this.rendered = null;
    this.progress.set(null);
  }

  private label(pair: Pair): string {
    if (pair.a === null) return this.i18n.t('pcm.pair.added', { b: pair.b! + 1 });
    if (pair.b === null) return this.i18n.t('pcm.pair.removed', { a: pair.a + 1 });
    return this.i18n.t('pcm.pair', { a: pair.a + 1, b: pair.b + 1 });
  }

  private sourceOf(side: Side, index: number | null) {
    const source = this.slots[side]().source;
    return source && index !== null ? { doc: source.doc, index } : null;
  }

  private async scan(pairs: Pair[]): Promise<void> {
    const turn = ++this.scanTurn;
    const todo = pairs.filter((p) => p.a !== null && p.b !== null && !this.visual().has(`${p.a}-${p.b}`));
    if (!todo.length) return this.progress.set(null);
    for (let i = 0; i < todo.length; i++) {
      this.progress.set({ done: i, total: todo.length });
      const p = todo[i];
      let changed = true; // una pagina che non si riesce a disegnare non può risultare «uguale»
      try {
        const img = await renderPair(this.sourceOf('a', p.a), this.sourceOf('b', p.b), SCAN_SIDE);
        changed = img.resized || diffPixels(img.a.data, img.b.data, SCAN_THRESHOLD) > 0;
      } catch {
        /* resta «cambiata» */
      }
      if (turn !== this.scanTurn) return;
      this.visual.update((m) => new Map(m).set(`${p.a}-${p.b}`, changed));
      // lascia respirare l'interfaccia fra una pagina e l'altra
      await new Promise((r) => setTimeout(r));
      if (turn !== this.scanTurn) return;
    }
    this.progress.set(null);
  }

  private async draw(canvas: HTMLCanvasElement | undefined, other: HTMLCanvasElement | undefined): Promise<void> {
    const turn = ++this.drawTurn;
    this.percent.set('');
    this.renderFailed.set(false);
    const pair = this.current()?.pair;
    if (!canvas || !pair) return;
    const view = this.view();
    try {
      const key = `${pair.a}-${pair.b}`;
      const img = this.rendered?.key === key ? this.rendered.img : await renderPair(this.sourceOf('a', pair.a), this.sourceOf('b', pair.b), DETAIL_SIDE);
      if (turn !== this.drawTurn) return;
      this.rendered = { key, img };
      const { width, height } = img.a;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      const out = ctx.createImageData(width, height);
      const changed = diffPixels(img.a.data, img.b.data, this.threshold(), out.data);
      this.percent.set(formatPercent(changed, width * height, this.i18n.locale()));
      if (view === 'diff') ctx.putImageData(out, 0, 0);
      else if (view === 'side') {
        ctx.putImageData(img.a, 0, 0);
        if (other) {
          other.width = width;
          other.height = height;
          other.getContext('2d')!.putImageData(img.b, 0, 0);
        }
      } else {
        const top = document.createElement('canvas');
        top.width = width;
        top.height = height;
        top.getContext('2d')!.putImageData(img.b, 0, 0);
        ctx.putImageData(img.a, 0, 0);
        ctx.globalAlpha = this.opacity() / 100;
        ctx.drawImage(top, 0, 0);
        ctx.globalAlpha = 1;
        top.width = top.height = 0;
      }
    } catch {
      if (turn !== this.drawTurn) return;
      canvas.width = canvas.height = 0;
      this.renderFailed.set(true);
    }
  }
}
