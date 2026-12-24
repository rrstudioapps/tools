// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { IoPanel } from '../../shared/io-panel';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { textStats } from '../../shared/text-stats';
import { MAX_DEPTH, MAX_INPUT, formatGraphql, minifyGraphql, parseGraphql } from './graphql-formatter';
import { GQL_DICTIONARIES } from './graphql-formatter.i18n';
import { SHARE_SCHEMA } from './graphql-formatter.share';

type Action = 'format' | 'minify';
type Indent = '2' | '4';

/** Nomi inglesi in entrambe le lingue, come si usa negli schemi. */
const SAMPLES = {
  query:
    'query Orders($customer:ID!,$limit:Int=10){customer(id:$customer){name,orders(first:$limit,status:[NEW,SHIPPED]){id total ...Lines}}}\n' +
    '# shared fields\nfragment Lines on Order{lines{product quantity price @include(if:true)}}',
  schema:
    '"An order of the shop"\ntype Order implements Node{id:ID! status:Status! lines(first:Int=20):[Line!]!}\n' +
    'interface Node{id:ID!} enum Status{NEW SHIPPED} type Line{product:String! quantity:Int! price:Float}',
};

@Component({
  selector: 'app-graphql-formatter',
  imports: [ShareLink, PrivacyNote, Segmented, IoPanel, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './graphql-formatter.page.html',
  styleUrl: './graphql-formatter.page.scss',
})
export class GraphqlFormatterPage {
  protected readonly i18n = inject(I18nService);
  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');

  protected readonly input = signal('');
  protected readonly action = signal<Action>('format');
  protected readonly indent = signal<Indent>('2');
  private readonly fileError = signal<'toolarge' | 'read' | null>(null);

  protected readonly actions = computed<SegmentOption<Action>[]>(() => [
    { value: 'format', label: this.i18n.t('gql.format') },
    { value: 'minify', label: this.i18n.t('gql.minify') },
  ]);
  protected readonly indents = computed<SegmentOption<Indent>[]>(() => [
    { value: '2', label: this.i18n.t('gql.indent.2') },
    { value: '4', label: this.i18n.t('gql.indent.4') },
  ]);

  private readonly parsed = computed(() => (this.input().trim() === '' ? null : parseGraphql(this.input())));

  protected readonly output = computed(() => {
    const p = this.parsed();
    if (!p?.ok) return '';
    return this.action() === 'minify' ? minifyGraphql(p.doc) : formatGraphql(p.doc, this.indent() === '4' ? 4 : 2);
  });

  protected readonly error = computed(() => {
    const p = this.parsed();
    return p && !p.ok ? p.error : null;
  });

  protected readonly status = computed(() => {
    const file = this.fileError();
    if (file) return { ok: false, text: this.i18n.t('gql.err.file.' + file) };
    const e = this.error();
    if (e) {
      if (e.code === 'tooLarge') return { ok: false, text: this.i18n.t('gql.err.tooLarge', { max: this.number(MAX_INPUT) }) };
      const wanted = e.wanted ? this.i18n.t('gql.want.' + e.wanted) : `«${e.token}»`;
      const found = e.found ? `«${e.found}»` : this.i18n.t('gql.end');
      const what = this.i18n.t('gql.err.' + e.code, { wanted, found, max: MAX_DEPTH });
      return { ok: false, text: `${this.i18n.t('gql.at', { line: e.line, column: e.column })}: ${what}` };
    }
    const p = this.parsed();
    if (!p?.ok) return null;
    const s = p.doc.summary;
    return { ok: true, text: this.i18n.t('gql.valid', { op: s.operations, fr: s.fragments, ty: s.types }) };
  });

  /** La riga dell'errore con un segno sotto la colonna. */
  protected readonly excerpt = computed(() => {
    const e = this.error();
    if (!e || e.code === 'tooLarge' || this.fileError()) return '';
    const line = this.input().split(/\r\n|\n|\r/)[e.line - 1] ?? '';
    const from = Math.max(0, e.column - 40);
    const shown = line.slice(from, from + 80);
    return `${shown}\n${shown.slice(0, e.column - 1 - from).replace(/[^\t]/g, ' ')}^`;
  });

  protected readonly meta = computed(() => this.counter(this.input()));
  protected readonly outputMeta = computed(() => (this.output() ? this.counter(this.output()) : ''));

  // Link di condivisione: stato nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { input: this.input, action: this.action, indent: this.indent };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.fileError.set(null);
  }

  constructor() {
    this.i18n.register(GQL_DICTIONARIES);
  }

  private number(n: number): string {
    return new Intl.NumberFormat(this.i18n.locale()).format(n);
  }

  private counter(text: string): string {
    const s = textStats(text);
    return this.i18n.t('common.counter', { chars: this.number(s.chars), bytes: this.number(s.bytes) });
  }

  protected setInput(text: string): void {
    this.fileError.set(null);
    this.input.set(text);
  }

  protected loadSample(kind: keyof typeof SAMPLES): void {
    this.setInput(SAMPLES[kind]);
  }

  protected setIndent(v: Indent): void {
    this.indent.set(v);
    this.action.set('format');
  }

  /** Porta il cursore sul punto dell'errore. */
  protected goToError(): void {
    const e = this.error();
    const el = this.area()?.nativeElement;
    if (!e || !el) return;
    // la textarea usa solo «\n» come fine riga
    const lines = el.value.split('\n');
    const at = lines.slice(0, e.line - 1).reduce((sum, l) => sum + l.length + 1, 0) + e.column - 1;
    el.focus();
    el.setSelectionRange(at, Math.min(at + 1, el.value.length));
  }

  protected onFile(f: File): void {
    this.fileError.set(null);
    // un carattere occupa al massimo 4 byte: oltre è di sicuro troppo lungo
    if (f.size > MAX_INPUT * 4) return this.fileError.set('toolarge');
    f.text().then(
      (text) => this.setInput(text),
      () => this.fileError.set('read'),
    );
  }

  protected download(): void {
    const out = this.output();
    const p = this.parsed();
    if (!out || !p?.ok) return;
    saveBytes(new TextEncoder().encode(out), p.doc.summary.types ? 'schema.graphql' : 'query.graphql', 'application/graphql');
  }
}
