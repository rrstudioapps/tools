// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { pngSize } from '../org-chart/org-chart';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import {
  LIMITS, MindError, countNodes, layout, mapSvg, opmlToOutline, parseOutline, toMarkdown, toOpml, type Node, type Sides,
} from './mind-map-maker';
import { MMP_DICTIONARIES } from './mind-map-maker.i18n';
import { SHARE_SCHEMA } from './mind-map-maker.share';

@Component({
  selector: 'app-mind-map-maker',
  imports: [ShareLink, PrivacyNote, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mind-map-maker.page.html',
  styleUrl: './mind-map-maker.page.scss',
})
export class MindMapMakerPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxText = LIMITS.text;
  protected readonly text = signal('');
  protected readonly sides = signal<Sides>('both');
  protected readonly colors = signal(true);
  protected readonly fit = signal(true);
  protected readonly fileError = signal('');
  protected readonly pngFailed = signal(false);
  private readonly collapsed = signal<ReadonlySet<string>>(new Set());

  protected readonly sideOptions = computed<SegmentOption<Sides>[]>(() =>
    (['both', 'right'] as const).map((value) => ({ value, label: this.i18n.t('mmp.sides.' + value) })),
  );

  private readonly parsed = computed<{ root: Node | null; error: string }>(() => {
    try {
      return { root: parseOutline(this.text(), this.i18n.t('mmp.title')), error: '' };
    } catch (e) {
      if (!(e instanceof MindError)) throw e;
      return { root: null, error: this.i18n.t('mmp.err.' + e.code) };
    }
  });
  protected readonly error = computed(() => this.fileError() || this.parsed().error);
  protected readonly total = computed(() => {
    const root = this.parsed().root;
    return root ? countNodes(root) : 0;
  });
  protected readonly drawing = computed(() => {
    const root = this.parsed().root;
    if (!root) return null;
    const map = layout(root, this.sides(), this.collapsed(), this.colors());
    const svg = mapSvg(map);
    const percent = (v: number, total: number) => (v / total) * 100;
    return {
      svg,
      // anteprima come immagine: il testo dell'utente non diventa mai markup della pagina
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
      width: map.width,
      height: map.height,
      handles: map.nodes
        .filter((n) => n.children > 0 && n.side !== 0)
        .map((n) => ({
          id: n.id,
          name: n.lines.join(' '),
          open: n.hidden === 0,
          left: percent(n.x, map.width),
          top: percent(n.y, map.height),
          width: percent(n.width, map.width),
          height: percent(n.height, map.height),
        })),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { text: this.text, sides: this.sides, colors: this.colors };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(MMP_DICTIONARIES);
  }

  protected setText(value: string): void {
    this.fileError.set('');
    this.text.set(value);
  }

  private replace(value: string): void {
    this.collapsed.set(new Set());
    this.setText(value);
  }

  protected example(): void {
    this.replace(this.i18n.t('mmp.example'));
  }

  protected clear(): void {
    this.replace('');
    this.pngFailed.set(false);
  }

  protected toggle(id: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected expandAll(): void {
    this.collapsed.set(new Set());
  }

  protected collapseMain(): void {
    this.collapsed.set(new Set((this.parsed().root?.children ?? []).filter((c) => c.children.length).map((c) => c.id)));
  }

  protected async importFile(file: File): Promise<void> {
    try {
      if (file.size > LIMITS.file) throw new MindError('size');
      this.replace(opmlToOutline(await file.text()));
    } catch (e) {
      this.fileError.set(this.i18n.t('mmp.err.' + (e instanceof MindError ? e.code : 'opml')));
    }
  }

  private save(content: string, extension: string, type: string): void {
    saveBytes(new TextEncoder().encode(content), `${this.i18n.t('mmp.file')}.${extension}`, type);
  }

  protected downloadSvg(): void {
    const d = this.drawing();
    if (d) this.save(d.svg, 'svg', 'image/svg+xml');
  }

  protected downloadMarkdown(): void {
    const root = this.parsed().root;
    if (root) this.save(toMarkdown(root), 'md', 'text/markdown');
  }

  protected downloadOpml(): void {
    const root = this.parsed().root;
    if (root) this.save(toOpml(root), 'opml', 'text/x-opml');
  }

  protected async downloadPng(): Promise<void> {
    const d = this.drawing();
    if (!d || !this.isBrowser) return;
    const name = this.i18n.t('mmp.file') + '.png';
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(d.svg, pngSize(d.width, d.height), 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }
}
