// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton, writeClipboard } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SPC_DICTIONARIES } from './special-characters.i18n';
import { SHARE_SCHEMA } from './special-characters.share';
import {
  ALL_SYMBOLS,
  GROUP_FILTERS,
  GROUP_IDS,
  MAX_QUERY,
  cssEscape,
  htmlEntity,
  macShortcut,
  searchSymbols,
  unicodeCode,
  windowsAlt,
  type GroupFilter,
  type SymbolInfo,
} from './special-characters';

@Component({
  selector: 'app-special-characters',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './special-characters.page.html',
  styleUrl: './special-characters.page.scss',
})
export class SpecialCharactersPage {
  protected readonly i18n = inject(I18nService);

  protected readonly filters = GROUP_FILTERS;
  protected readonly maxQuery = MAX_QUERY;
  protected readonly query = signal('');
  protected readonly group = signal<GroupFilter>('all');
  private readonly chosen = signal('');
  /** Ultimo simbolo copiato con un clic sulla griglia; null se la copia non è riuscita. */
  protected readonly copied = signal<string | null>('');

  protected readonly results = computed(() => searchSymbols(this.query(), this.group()));
  protected readonly sections = computed(() =>
    GROUP_IDS.map((id) => ({ id, symbols: this.results().filter((s) => s.group === id) })).filter((s) => s.symbols.length > 0),
  );
  /** Il simbolo scelto, finché è fra i risultati; altrimenti il primo trovato. */
  protected readonly current = computed(() => this.results().find((s) => s.char === this.chosen()) ?? this.results()[0] ?? null);
  protected readonly details = computed(() => {
    const s = this.current();
    if (!s) return null;
    return {
      char: s.char,
      name: this.name(s),
      code: unicodeCode(s.char),
      entity: htmlEntity(s.char),
      css: cssEscape(s.char),
      windows: windowsAlt(s.char),
      mac: macShortcut(s.char),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ q: this.query(), group: this.group(), char: this.current()?.char ?? '' });

  constructor() {
    this.i18n.register(SPC_DICTIONARIES);
  }

  protected name(s: SymbolInfo): string {
    return this.i18n.lang() === 'it' ? s.it : s.en;
  }

  /** I caratteri invisibili si mostrano con una sigla. */
  protected glyph(char: string): string {
    return char === '\u00a0' ? 'NBSP' : char;
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['q'] === 'string') this.query.set(data['q']);
    if (GROUP_FILTERS.includes(data['group'] as GroupFilter)) this.group.set(data['group'] as GroupFilter);
    const char = data['char'];
    if (typeof char === 'string' && ALL_SYMBOLS.some((s) => s.char === char)) this.chosen.set(char);
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.copied.set('');
  }

  protected setGroup(value: string): void {
    this.group.set(value as GroupFilter);
    this.copied.set('');
  }

  protected async pick(char: string): Promise<void> {
    this.chosen.set(char);
    this.copied.set('');
    const ok = await writeClipboard(char);
    if (this.chosen() === char) this.copied.set(ok ? char : null);
  }

  protected clear(): void {
    this.setQuery('');
    this.group.set('all');
    this.chosen.set('');
  }
}
