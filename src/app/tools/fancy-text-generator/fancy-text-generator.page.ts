// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { FANCY_STYLES, MAX_TEXT, applyStyle } from './fancy-text-generator';
import { FNC_DICTIONARIES } from './fancy-text-generator.i18n';
import { FANCY_SHARE_MAX, SHARE_SCHEMA } from './fancy-text-generator.share';

@Component({
  selector: 'app-fancy-text-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fancy-text-generator.page.html',
  styleUrl: './fancy-text-generator.page.scss',
})
export class FancyTextGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxText = MAX_TEXT;

  protected readonly text = signal('Hello World 2026');
  protected readonly rows = computed(() =>
    FANCY_STYLES.map((s) => ({ id: s.id, out: applyStyle(this.text(), s.id) })),
  );
  protected readonly empty = computed(() => this.text() === '');

  // Link di condivisione: solo il testo breve, nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ text: this.text().slice(0, FANCY_SHARE_MAX) });
  protected restoreShared(data: ShareData): void {
    if (typeof data['text'] === 'string') this.text.set(data['text']);
  }

  constructor() {
    this.i18n.register(FNC_DICTIONARIES);
  }

  protected clear(): void {
    this.text.set('');
  }
}
