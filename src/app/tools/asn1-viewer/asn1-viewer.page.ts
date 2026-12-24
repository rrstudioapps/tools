// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  Asn1Error, MAX_BYTES, content, describe, dump, flatten, parse, readFile, readText, tagName, toHex,
  type Asn1Node, type Block, type InputKind,
} from './asn1-viewer';
import { ASN_DICTIONARIES } from './asn1-viewer.i18n';
import { SHARE_SCHEMA } from './asn1-viewer.share';

/** Righe dell'albero a schermo: oltre, si chiudono i rami (la copia resta completa). */
const MAX_ROWS = 2000;
const HEX_SHOWN = 2048;

/** Chiave RSA pubblica in formato SPKI generata per l'esempio (modulo accorciato a 16 byte). */
const EXAMPLE = '302c300d06092a864886f70d0101010500031b003018021100c3a1f0b2d4e6a8c0123456789abcdef10203010001';

interface Source {
  kind: InputKind;
  blocks: Block[];
}

@Component({
  selector: 'app-asn1-viewer',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './asn1-viewer.page.html',
  styleUrl: './asn1-viewer.page.scss',
})
export class Asn1ViewerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly tagName = tagName;

  protected readonly input = signal('');
  private readonly file = signal<{ name: string; source: Source } | null>(null);
  protected readonly fileName = computed(() => this.file()?.name ?? '');
  private readonly fileError = signal<Asn1Error | 'read' | null>(null);
  protected readonly deep = signal(true);
  protected readonly blockIndex = signal(0);
  private readonly closed = signal<ReadonlySet<number>>(new Set());
  private readonly selectedOffset = signal(-1);
  private loadId = 0;

  private readonly source = computed<{ value: Source | null; error: Asn1Error | null }>(() => {
    const file = this.file();
    if (file) return { value: file.source, error: null };
    const text = this.input();
    if (!text.trim()) return { value: null, error: null };
    return this.attempt(() => readText(text));
  });

  protected readonly blocks = computed(() => this.source().value?.blocks ?? []);
  protected readonly kind = computed(() => this.source().value?.kind ?? null);
  protected readonly block = computed(() => this.blocks()[this.blockIndex()] ?? this.blocks()[0]);

  private readonly tree = computed<{ value: { data: Uint8Array; nodes: Asn1Node[] } | null; error: Asn1Error | null }>(() => {
    const block = this.block();
    const deep = this.deep();
    if (!block) return { value: null, error: null };
    return this.attempt(() => ({ data: block.bytes, nodes: parse(block.bytes, deep) }));
  });

  protected readonly parsed = computed(() => this.tree().value);

  protected readonly errorText = computed(() => {
    const e = this.fileError() ?? this.source().error ?? this.tree().error;
    if (!e) return '';
    return e === 'read' ? this.i18n.t('asn.err.read') : this.i18n.t('asn.err.' + e.code, { at: e.at });
  });

  private readonly allRows = computed(() => {
    const p = this.parsed();
    return p ? flatten(p.nodes, this.closed()) : [];
  });
  protected readonly hidden = computed(() => Math.max(0, this.allRows().length - MAX_ROWS));
  protected readonly rows = computed(() => {
    const p = this.parsed();
    if (!p) return [];
    const closed = this.closed();
    return this.allRows()
      .slice(0, MAX_ROWS)
      .map(({ node, depth }) => ({
        node,
        indent: Math.min(depth, 12),
        name: tagName(node),
        value: describe(p.data, node),
        open: !closed.has(node.offset),
      }));
  });
  protected readonly total = computed(() => {
    const p = this.parsed();
    return p ? flatten(p.nodes).length : 0;
  });
  protected readonly dumpText = computed(() => {
    const p = this.parsed();
    return p ? dump(p.data, p.nodes) : '';
  });

  protected readonly detail = computed(() => {
    const p = this.parsed();
    const offset = this.selectedOffset();
    const node = p ? this.allRows().find((r) => r.node.offset === offset)?.node : undefined;
    if (!p || !node) return null;
    const bytes = content(p.data, node);
    return {
      node,
      name: tagName(node),
      value: describe(p.data, node, 8000),
      hex: toHex(bytes, HEX_SHOWN),
      cut: bytes.length > HEX_SHOWN,
      fullHex: toHex(bytes),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ deep: this.deep() });

  constructor() {
    this.i18n.register(ASN_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['deep'] === 'boolean') this.deep.set(data['deep']);
  }

  private attempt<T>(fn: () => T): { value: T | null; error: Asn1Error | null } {
    try {
      return { value: fn(), error: null };
    } catch (e) {
      if (e instanceof Asn1Error) return { value: null, error: e };
      throw e;
    }
  }

  private resetView(): void {
    this.blockIndex.set(0);
    this.closed.set(new Set());
    this.selectedOffset.set(-1);
  }

  protected setInput(text: string): void {
    this.loadId++;
    this.file.set(null);
    this.fileError.set(null);
    this.input.set(text);
    this.resetView();
  }

  protected async onFile(f: File): Promise<void> {
    this.setInput('');
    const id = this.loadId;
    if (f.size > MAX_BYTES) {
      this.fileError.set(new Asn1Error('too-large'));
      return;
    }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (id !== this.loadId) return;
      const read = this.attempt(() => readFile(bytes));
      if (read.value) this.file.set({ name: f.name, source: read.value });
      else this.fileError.set(read.error);
    } catch {
      if (id === this.loadId) this.fileError.set('read');
    }
  }

  protected example(): void {
    this.setInput(EXAMPLE);
  }

  protected selectBlock(index: number): void {
    this.blockIndex.set(index);
    this.closed.set(new Set());
    this.selectedOffset.set(-1);
  }

  protected select(node: Asn1Node): void {
    this.selectedOffset.set(node.offset);
  }

  protected isSelected(node: Asn1Node): boolean {
    return this.selectedOffset() === node.offset;
  }

  protected toggle(node: Asn1Node): void {
    const next = new Set(this.closed());
    if (!next.delete(node.offset)) next.add(node.offset);
    this.closed.set(next);
  }

  protected expandAll(): void {
    this.closed.set(new Set());
  }

  /** Chiude tutto tranne il primo livello. */
  protected collapseAll(): void {
    const p = this.parsed();
    if (!p) return;
    const roots = new Set(p.nodes.map((n) => n.offset));
    this.closed.set(new Set(flatten(p.nodes).filter((r) => r.node.children.length && !roots.has(r.node.offset)).map((r) => r.node.offset)));
  }
}
