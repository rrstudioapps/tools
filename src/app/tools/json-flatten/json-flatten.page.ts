// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { JSON_ERROR_DICTIONARIES } from '../json-formatter/json-error.i18n';
import { readJson } from '../json-patch-apply/json-patch-apply';
import { FlatError, SEPARATORS, flatten, unflatten, type ArrayStyle, type FlatOptions, type Separator } from './json-flatten';
import { JFL_DICTIONARIES } from './json-flatten.i18n';
import { SHARE_SCHEMA } from './json-flatten.share';

type Direction = 'flatten' | 'unflatten';

type Result =
  | { state: 'empty' }
  | { state: 'error'; text: string }
  | { state: 'ok'; output: string; count: number | null; unsafeNumber: boolean };

const EXAMPLES: Record<Direction, string> = {
  flatten: `{
  "user": {
    "name": "Ada",
    "roles": ["admin", "editor"]
  },
  "app.version": "2.1",
  "tags": []
}`,
  unflatten: `{
  "user.name": "Ada",
  "user.roles[0]": "admin",
  "user.roles[1]": "editor",
  "active": true
}`,
};

@Component({
  selector: 'app-json-flatten',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-flatten.page.html',
  styleUrl: './json-flatten.page.scss',
})
export class JsonFlattenPage {
  protected readonly i18n = inject(I18nService);

  protected readonly direction = signal<Direction>('flatten');
  protected readonly separator = signal<Separator>('.');
  protected readonly arrays = signal<ArrayStyle>('bracket');
  protected readonly text = signal('');
  protected readonly separators = SEPARATORS;

  protected readonly directions = computed<SegmentOption<Direction>[]>(() => [
    { value: 'flatten', label: this.i18n.t('jfl.direction.flatten') },
    { value: 'unflatten', label: this.i18n.t('jfl.direction.unflatten') },
  ]);
  protected readonly styles = computed<SegmentOption<ArrayStyle>[]>(() => [
    { value: 'bracket', label: this.i18n.t('jfl.arrays.bracket') },
    { value: 'dot', label: this.i18n.t('jfl.arrays.dot', { sep: this.separator() }) },
  ]);

  private readonly read = computed(() => readJson(this.text()));

  protected readonly result = computed<Result>(() => {
    const r = this.read();
    if (!r.ok) {
      if (r.error === 'empty') return { state: 'empty' };
      if (r.error !== 'syntax') return { state: 'error', text: this.i18n.t('jfl.err.' + r.error) };
      const why = this.i18n.t('jerr.' + r.why.kind, 'what' in r.why ? { what: r.why.what } : undefined);
      const key = r.line !== null && r.column !== null ? 'jfl.err.at' : 'jfl.err.in';
      return { state: 'error', text: this.i18n.t(key, { line: r.line ?? 0, column: r.column ?? 0, why }) };
    }
    const options: FlatOptions = { separator: this.separator(), arrays: this.arrays() };
    try {
      let output: unknown;
      let count: number | null = null;
      if (this.direction() === 'flatten') {
        const flat = flatten(r.value, options);
        count = Object.keys(flat).length;
        output = flat;
      } else output = unflatten(r.value, options);
      return { state: 'ok', output: JSON.stringify(output, null, 2), count, unsafeNumber: r.unsafeNumber };
    } catch (e) {
      if (!(e instanceof FlatError)) throw e;
      const path = e.path.length > 80 ? e.path.slice(0, 80) + '…' : e.path;
      return { state: 'error', text: this.i18n.t('jfl.err.' + e.code, { path }) };
    }
  });

  // Link di condivisione: nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { direction: this.direction, separator: this.separator, arrays: this.arrays, text: this.text };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(JSON_ERROR_DICTIONARIES);
    this.i18n.register(JFL_DICTIONARIES);
  }

  /** L'esempio di una direzione non vale per l'altra: se è ancora quello, si cambia. */
  protected setDirection(direction: Direction): void {
    if (this.text() === EXAMPLES[this.direction()]) this.text.set(EXAMPLES[direction]);
    this.direction.set(direction);
  }

  protected reverse(output: string): void {
    this.text.set(output);
    this.direction.update((d) => (d === 'flatten' ? 'unflatten' : 'flatten'));
  }

  protected loadExample(): void {
    this.text.set(EXAMPLES[this.direction()]);
  }

  protected download(output: string): void {
    const it = this.i18n.lang() === 'it';
    const name = this.direction() === 'flatten' ? (it ? 'appiattito.json' : 'flat.json') : it ? 'annidato.json' : 'nested.json';
    saveBytes(new TextEncoder().encode(output + '\n'), name, 'application/json');
  }
}
