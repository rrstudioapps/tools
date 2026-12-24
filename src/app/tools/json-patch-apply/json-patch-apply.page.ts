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
import {
  PatchError, applyMergePatch, applyPatch, generateMergePatch, generatePatch, readJson, type Read,
} from './json-patch-apply';
import { JPA_DICTIONARIES } from './json-patch-apply.i18n';
import { SHARE_SCHEMA } from './json-patch-apply.share';

type Kind = 'patch' | 'merge';
type Action = 'apply' | 'generate';
type Field = 'doc' | 'second';

type Result =
  | { state: 'empty' }
  | { state: 'error'; field: Field | null; text: string }
  | { state: 'ok'; output: string; ops: number | null; unsafeNumber: boolean; inexact: boolean };

const EXAMPLE_DOC = `{
  "name": "Ada",
  "tags": ["a", "b"],
  "active": true
}`;
const EXAMPLES = {
  patch: `[
  { "op": "test", "path": "/name", "value": "Ada" },
  { "op": "replace", "path": "/name", "value": "Grace" },
  { "op": "add", "path": "/tags/-", "value": "c" },
  { "op": "remove", "path": "/active" }
]`,
  merge: `{
  "name": "Grace",
  "active": null
}`,
  target: `{
  "name": "Grace",
  "tags": ["a", "b", "c"]
}`,
};

@Component({
  selector: 'app-json-patch-apply',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-patch-apply.page.html',
  styleUrl: './json-patch-apply.page.scss',
})
export class JsonPatchApplyPage {
  protected readonly i18n = inject(I18nService);

  protected readonly kind = signal<Kind>('patch');
  protected readonly action = signal<Action>('apply');
  protected readonly doc = signal('');
  protected readonly patch = signal('');
  protected readonly target = signal('');

  protected readonly kinds = computed<SegmentOption<Kind>[]>(() => [
    { value: 'patch', label: this.i18n.t('jpa.kind.patch') },
    { value: 'merge', label: this.i18n.t('jpa.kind.merge') },
  ]);
  protected readonly actions = computed<SegmentOption<Action>[]>(() => [
    { value: 'apply', label: this.i18n.t('jpa.action.apply') },
    { value: 'generate', label: this.i18n.t('jpa.action.generate') },
  ]);
  /** Il secondo campo è la patch da applicare oppure il documento modificato. */
  protected readonly second = computed(() => (this.action() === 'apply' ? this.patch() : this.target()));
  protected readonly secondLabel = computed(() => this.i18n.t(this.action() === 'apply' ? 'jpa.patch' : 'jpa.target'));

  private readonly readDoc = computed(() => readJson(this.doc()));
  private readonly readSecond = computed(() => readJson(this.second()));

  protected readonly result = computed<Result>(() => {
    const a = this.readDoc();
    const b = this.readSecond();
    if (!a.ok && a.error !== 'empty') return this.readError('doc', this.i18n.t('jpa.doc'), a);
    if (!b.ok && b.error !== 'empty') return this.readError('second', this.secondLabel(), b);
    if (!a.ok || !b.ok) return { state: 'empty' };
    const unsafeNumber = a.unsafeNumber || b.unsafeNumber;
    let value: unknown;
    let ops: number | null = null;
    let inexact = false;
    try {
      if (this.action() === 'apply') {
        value = this.kind() === 'patch' ? applyPatch(a.value, b.value) : applyMergePatch(a.value, b.value);
      } else if (this.kind() === 'patch') {
        const generated = generatePatch(a.value, b.value);
        value = generated;
        ops = generated.length;
      } else {
        const generated = generateMergePatch(a.value, b.value);
        value = generated.patch;
        inexact = !generated.exact;
      }
    } catch (e) {
      if (!(e instanceof PatchError)) throw e;
      const key = e.code === 'tooDeep' ? 'deepResult' : e.code;
      return { state: 'error', field: 'second', text: this.i18n.t('jpa.err.' + key, { op: e.op, path: e.pointer }) };
    }
    return { state: 'ok', output: JSON.stringify(value, null, 2), ops, unsafeNumber, inexact };
  });

  protected readonly errorField = computed(() => {
    const r = this.result();
    return r.state === 'error' ? r.field : null;
  });

  // Link di condivisione: nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { kind: this.kind, action: this.action, doc: this.doc, patch: this.patch, target: this.target };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(JSON_ERROR_DICTIONARIES);
    this.i18n.register(JPA_DICTIONARIES);
  }

  private readError(field: Field, label: string, r: Exclude<Read, { ok: true }>): Result {
    if (r.error !== 'syntax') return { state: 'error', field, text: this.i18n.t('jpa.err.in', { field: label, why: this.i18n.t('jpa.err.' + r.error) }) };
    const why = this.i18n.t('jerr.' + r.why.kind, 'what' in r.why ? { what: r.why.what } : undefined);
    const key = r.line !== null && r.column !== null ? 'jpa.err.at' : 'jpa.err.in';
    return { state: 'error', field, text: this.i18n.t(key, { field: label, line: r.line ?? 0, column: r.column ?? 0, why }) };
  }

  protected setSecond(text: string): void {
    (this.action() === 'apply' ? this.patch : this.target).set(text);
  }

  protected loadExample(): void {
    this.doc.set(EXAMPLE_DOC);
    this.patch.set(EXAMPLES[this.kind()]);
    this.target.set(EXAMPLES.target);
  }

  /** La patch di un formato non vale per l'altro: se è l'esempio, si cambia con quello giusto. */
  protected setKind(kind: Kind): void {
    if (this.patch() === EXAMPLES[this.kind()]) this.patch.set(EXAMPLES[kind]);
    this.kind.set(kind);
  }

  protected clear(): void {
    this.doc.set('');
    this.patch.set('');
    this.target.set('');
  }

  protected download(text: string): void {
    const name = this.action() === 'apply' ? (this.i18n.lang() === 'it' ? 'documento.json' : 'document.json') : 'patch.json';
    saveBytes(new TextEncoder().encode(text + '\n'), name, 'application/json');
  }
}
