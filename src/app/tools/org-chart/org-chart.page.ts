// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { parseCsv } from '../csv-json-converter/convert-io';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import {
  MAX_TEXT, OrgError, layout, orgSvg, parseIndented, parseRows, pngSize, type Org, type Orientation,
} from './org-chart';
import { OGC_DICTIONARIES } from './org-chart.i18n';
import { SHARE_SCHEMA } from './org-chart.share';

type Mode = 'indent' | 'table';

@Component({
  selector: 'app-org-chart',
  imports: [ShareLink, PrivacyNote, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './org-chart.page.html',
  styleUrl: './org-chart.page.scss',
})
export class OrgChartPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private parseToken = 0;

  protected readonly maxText = MAX_TEXT;
  protected readonly mode = signal<Mode>('indent');
  protected readonly text = signal('');
  protected readonly table = signal('');
  protected readonly orientation = signal<Orientation>('vertical');
  protected readonly colors = signal(true);
  protected readonly fit = signal(true);
  protected readonly pngFailed = signal(false);
  private readonly matrix = signal<string[][]>([]);

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'indent', label: this.i18n.t('ogc.mode.indent') },
    { value: 'table', label: this.i18n.t('ogc.mode.table') },
  ]);
  protected readonly orientations = computed<SegmentOption<Orientation>[]>(() => [
    { value: 'vertical', label: this.i18n.t('ogc.vertical') },
    { value: 'horizontal', label: this.i18n.t('ogc.horizontal') },
  ]);
  protected readonly input = computed(() => (this.mode() === 'indent' ? this.text() : this.table()));

  private readonly parsed = computed<{ org: Org | null; error: string }>(() => {
    const indent = this.mode() === 'indent';
    if (indent ? !this.text().trim() : !this.matrix().length) return { org: null, error: '' };
    try {
      return { org: indent ? parseIndented(this.text()) : parseRows(this.matrix()), error: '' };
    } catch (e) {
      if (!(e instanceof OrgError)) throw e;
      return { org: null, error: this.i18n.t('ogc.err.' + e.code, { name: e.detail }) };
    }
  });
  protected readonly error = computed(() => this.parsed().error);
  protected readonly warnings = computed(() =>
    (this.parsed().org?.warnings ?? []).map((w) =>
      w.code === 'unknown'
        ? this.i18n.t('ogc.warn.unknown', { name: w.name, manager: w.manager })
        : this.i18n.t('ogc.warn.cycle', { names: [...w.names, w.names[0]].join(' → ') }),
    ),
  );

  protected readonly drawing = computed(() => {
    const org = this.parsed().org;
    if (!org) return null;
    const l = layout(org.people, this.orientation());
    const svg = orgSvg(l, this.colors());
    // anteprima come immagine: il testo dell'utente non diventa mai markup della pagina
    return { svg, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), width: l.width, height: l.height };
  });
  /** Gli stessi dati del disegno, come elenco leggibile. */
  protected readonly list = computed(() => {
    const people = this.parsed().org?.people ?? [];
    return people.map((p) => {
      const boss = p.manager < 0 ? '' : ` (${this.i18n.t('ogc.reports', { name: people[p.manager].name })})`;
      return { line: (p.role ? `${p.name}, ${p.role}` : p.name) + boss };
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, text: this.text, table: this.table, orientation: this.orientation, colors: this.colors };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(OGC_DICTIONARIES);
    effect(() => {
      const text = this.table();
      if (!this.isBrowser) return;
      const token = ++this.parseToken;
      if (!text.trim()) {
        this.matrix.set([]);
        return;
      }
      void parseCsv(text, 'auto').then((r) => {
        if (token === this.parseToken) this.matrix.set(r.rows);
      });
    });
  }

  protected setInput(value: string): void {
    (this.mode() === 'indent' ? this.text : this.table).set(value);
  }

  protected example(): void {
    this.setInput(this.i18n.t('ogc.example.' + this.mode()));
  }

  protected clear(): void {
    this.text.set('');
    this.table.set('');
    this.pngFailed.set(false);
  }

  protected downloadSvg(): void {
    const d = this.drawing();
    if (d) saveBytes(new TextEncoder().encode(d.svg), this.i18n.t('ogc.file') + '.svg', 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    const d = this.drawing();
    if (!d || !this.isBrowser) return;
    const name = this.i18n.t('ogc.file') + '.png';
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(d.svg, pngSize(d.width, d.height), 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }
}
