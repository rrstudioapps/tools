// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { pngSize } from '../org-chart/org-chart';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import { LIMITS, SequenceError, draw, parse, type Diagram } from './sequence-diagram';
import { SQD_DICTIONARIES } from './sequence-diagram.i18n';
import { SHARE_SCHEMA } from './sequence-diagram.share';

const SYNTAX = ['participant', 'sync', 'async', 'reply', 'self', 'active', 'note', 'block', 'other'] as const;

@Component({
  selector: 'app-sequence-diagram',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sequence-diagram.page.html',
  styleUrl: './sequence-diagram.page.scss',
})
export class SequenceDiagramPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxText = LIMITS.text;
  protected readonly syntax = SYNTAX;
  protected readonly text = signal('');
  protected readonly fit = signal(true);
  protected readonly pngFailed = signal(false);

  private readonly parsed = computed<{ diagram: Diagram | null; error: string }>(() => {
    try {
      const diagram = parse(this.text());
      return { diagram: diagram.participants.length ? diagram : null, error: '' };
    } catch (e) {
      if (!(e instanceof SequenceError)) throw e;
      const what = this.i18n.t('sqd.err.' + e.code, { detail: e.detail });
      return { diagram: null, error: this.i18n.t('sqd.error', { line: e.line, what }) };
    }
  });
  protected readonly error = computed(() => this.parsed().error);
  protected readonly drawing = computed(() => {
    const diagram = this.parsed().diagram;
    if (!diagram) return null;
    const d = draw(diagram);
    // anteprima come immagine: il testo dell'utente non diventa mai markup della pagina
    return { ...d, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg) };
  });
  protected readonly messages = computed(() => {
    const d = this.parsed().diagram;
    if (!d) return [];
    return d.events.flatMap((e) =>
      e.kind === 'message'
        ? [
            this.i18n.t('sqd.msg', {
              from: d.participants[e.from].label,
              to: d.participants[e.to].label,
              arrow: this.i18n.t('sqd.arrow.' + e.arrow),
              text: e.text,
            }),
          ]
        : [],
    );
  });
  protected readonly participantCount = computed(() => this.parsed().diagram?.participants.length ?? 0);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ text: this.text() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['text'] === 'string') this.text.set(data['text']);
  }

  constructor() {
    this.i18n.register(SQD_DICTIONARIES);
  }

  protected example(): void {
    this.text.set(this.i18n.t('sqd.example'));
  }

  protected clear(): void {
    this.text.set('');
    this.pngFailed.set(false);
  }

  protected downloadSvg(): void {
    const d = this.drawing();
    if (d) saveBytes(new TextEncoder().encode(d.svg), this.i18n.t('sqd.file') + '.svg', 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    const d = this.drawing();
    if (!d || !this.isBrowser) return;
    const name = this.i18n.t('sqd.file') + '.png';
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(d.svg, pngSize(d.width, d.height), 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }
}
