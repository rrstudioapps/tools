// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './proto-viewer.share';
import { PRV_DICTIONARIES } from './proto-viewer.i18n';
import { MAX_INPUT, jsonSkeleton, parseProto, searchDefinitions, type Definition, type Field, type Rpc } from './proto-viewer';

/** Definizioni mostrate al massimo: oltre, si restringe con la ricerca. */
const MAX_SHOWN = 100;

const EXAMPLE = `syntax = "proto3";
package shop.v1;

// Un ordine del negozio
message Order {
  reserved 2;
  int64 id = 1;
  repeated Item items = 3; // almeno uno
  map<string, int32> stock_by_shop = 4;
  oneof payment {
    string card_token = 5;
    bool cash = 6;
  }
  Status status = 7;

  message Item {
    string sku = 1;
    uint32 quantity = 2;
  }

  enum Status {
    STATUS_UNSPECIFIED = 0;
    STATUS_PAID = 1;
  }
}

message OrderRequest {
  int64 id = 1;
}

service Orders {
  rpc GetOrder(OrderRequest) returns (Order);
  rpc WatchOrder(OrderRequest) returns (stream Order);
}
`;

@Component({
  selector: 'app-proto-viewer',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proto-viewer.page.html',
  styleUrl: './proto-viewer.page.scss',
})
export class ProtoViewerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly source = signal('');
  protected readonly query = signal('');
  protected readonly selected = signal('');
  protected readonly fileError = signal(false);

  protected readonly file = computed(() => (this.source().trim() ? parseProto(this.source()) : null));
  protected readonly summary = computed(() => {
    const f = this.file();
    if (!f) return '';
    const count = (kind: Definition['kind']): number => f.definitions.filter((d) => d.kind === kind).length;
    return this.i18n.t('prv.summary', {
      syntax: f.syntax, package: f.package || this.i18n.t('prv.none'),
      messages: count('message'), enums: count('enum'), services: count('service'),
    });
  });
  protected readonly issues = computed(() =>
    (this.file()?.issues ?? []).map((i) => ({
      level: i.level,
      levelText: this.i18n.t('prv.level.' + i.level),
      text: this.i18n.t(i.name ? 'prv.issue' : 'prv.issue.line', { line: i.line, name: i.name, text: this.i18n.t('prv.err.' + i.code) }),
    })),
  );
  private readonly matches = computed(() => searchDefinitions(this.file()?.definitions ?? [], this.query()));
  protected readonly shown = computed(() => this.matches().slice(0, MAX_SHOWN));
  protected readonly truncated = computed(() => this.matches().length > MAX_SHOWN);
  protected readonly messages = computed(() => [...new Set((this.file()?.definitions ?? []).filter((d) => d.kind === 'message').map((d) => d.name))]);
  protected readonly current = computed(() => (this.messages().includes(this.selected()) ? this.selected() : (this.messages()[0] ?? '')));
  protected readonly json = computed(() => {
    const f = this.file();
    return f && this.current() ? jsonSkeleton(f, this.current()) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ query: this.query() });

  constructor() {
    this.i18n.register(PRV_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['query'] === 'string') this.query.set(data['query']);
  }

  protected typeText(f: Field): string {
    if (f.keyType) return `map<${f.keyType}, ${f.type}>`;
    return f.label ? `${f.label} ${f.type}` : f.type;
  }

  protected notes(f: Field): string {
    return [f.oneof && this.i18n.t('prv.oneof', { name: f.oneof }), f.options && `[${f.options}]`, f.comment].filter(Boolean).join(' · ');
  }

  protected rpcText(r: Rpc): string {
    return `rpc ${r.name}(${r.clientStream ? 'stream ' : ''}${r.request}) returns (${r.serverStream ? 'stream ' : ''}${r.response})`;
  }

  protected ranges(list: Definition['reserved'], names: string[] = []): string {
    return [...list.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`)), ...names].join(', ');
  }

  protected loadExample(): void {
    this.fileError.set(false);
    this.source.set(EXAMPLE);
  }

  protected async openFile(file: File): Promise<void> {
    this.fileError.set(false);
    try {
      if (file.size > MAX_INPUT) throw new Error('too big');
      this.source.set(await file.text());
    } catch {
      this.fileError.set(true);
    }
  }

  protected clear(): void {
    this.source.set('');
    this.query.set('');
    this.selected.set('');
    this.fileError.set(false);
  }
}
