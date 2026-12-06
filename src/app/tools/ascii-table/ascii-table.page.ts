// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton, writeClipboard } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_TEXT_CHARS, asciiRows, codesToText, filterRows, textToInfo, type CodeBase,
} from './ascii-table';
import { ASC_DICTIONARIES } from './ascii-table.i18n';
import { SHARE_SCHEMA } from './ascii-table.share';

@Component({
  selector: 'app-ascii-table',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ascii-table.page.html',
  styleUrl: './ascii-table.page.scss',
})
export class AsciiTablePage {
  protected readonly i18n = inject(I18nService);

  private readonly allRows = asciiRows();
  protected readonly query = signal('');
  protected readonly text = signal('Aé€😀');
  protected readonly codes = signal('72 0x69 U+21');
  protected readonly base = signal<CodeBase>('dec');
  protected readonly bases: CodeBase[] = ['dec', 'hex', 'oct', 'bin'];
  protected readonly maxText = MAX_TEXT_CHARS;

  /** Messaggio di conferma dell'ultima copia, letto dai lettori di schermo. */
  protected readonly status = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly rows = computed(() => {
    this.i18n.lang();
    return filterRows(this.allRows, this.query(), (c) => this.describe(c));
  });
  protected readonly info = computed(() => textToInfo(this.text()));
  protected readonly decoded = computed(() => codesToText(this.codes(), this.base()));
  /** Errore del convertitore codici → testo (stringa vuota se i codici sono vuoti o validi). */
  protected readonly codesError = computed(() => {
    const r = this.decoded();
    if (r.ok || r.error === 'empty') return '';
    return this.i18n.t('asc.err.' + r.error, { t: r.token });
  });
  protected readonly codesEmpty = computed(() => {
    const r = this.decoded();
    return !r.ok && r.error === 'empty';
  });
  protected readonly decodedText = computed(() => {
    const r = this.decoded();
    return r.ok ? r.text : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { query: this.query, text: this.text, codes: this.codes, base: this.base };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(ASC_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** Descrizione tradotta di un carattere di controllo (stringa vuota per gli altri). */
  protected describe(code: number): string {
    return code < 33 || code === 127 ? this.i18n.t('asc.ctl.' + code) : '';
  }

  /** Copia un testo e annuncia la conferma per 2 secondi. */
  protected async copy(value: string, label: string): Promise<void> {
    const ok = await writeClipboard(value);
    this.status.set(ok ? this.i18n.t('asc.copied', { v: label }) : this.i18n.t('asc.copy.fail'));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.status.set(''), 2000);
  }
}
