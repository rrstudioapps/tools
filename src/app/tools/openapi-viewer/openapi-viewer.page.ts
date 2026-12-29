// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_CHARS, MAX_OPERATIONS, curlCommand, findRefs, groupByTag, infoOf, namedSchemas, operationDetail, operations,
  parseSpec, pretty, schemaRows, searchOperations, servers, type Body, type Operation, type SchemaTable, type Spec, type SpecError,
} from './openapi-viewer';
import { OAV_DICTIONARIES } from './openapi-viewer.i18n';
import { SHARE_SCHEMA } from './openapi-viewer.share';

/** Oltre, le operazioni si mostrano a richiesta per non riempire la pagina di migliaia di nodi. */
const PAGE_SIZE = 200;

interface BodyView {
  mime: string;
  schema: SchemaTable | null;
  example: string;
}

const EXAMPLE = `openapi: 3.1.0
info:
  title: Libreria
  version: "1.0"
  description: API di esempio.
servers:
  - url: https://api.example.com/v1
tags:
  - name: libri
    description: Catalogo
security:
  - bearer: []
paths:
  /books:
    get:
      tags: [libri]
      summary: Elenca i libri
      parameters:
        - { name: limit, in: query, schema: { type: integer, default: 20 } }
      responses:
        "200":
          description: Elenco
          content:
            application/json:
              schema: { type: array, items: { $ref: "#/components/schemas/Book" } }
    post:
      tags: [libri]
      summary: Aggiunge un libro
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Book" }
      responses:
        "201": { description: Creato }
  /books/{id}:
    get:
      tags: [libri]
      summary: Legge un libro
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer, example: 7 } }
      responses:
        "200":
          description: Il libro
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Book" }
        "404": { description: Non trovato }
components:
  securitySchemes:
    bearer: { type: http, scheme: bearer }
  schemas:
    Book:
      type: object
      required: [title]
      properties:
        id: { type: integer, readOnly: true }
        title: { type: string, example: Il nome della rosa }
        sequel: { $ref: "#/components/schemas/Book" }
`;

const EXAMPLE_EN = `openapi: 3.1.0
info:
  title: Bookshop
  version: "1.0"
  description: Sample API.
servers:
  - url: https://api.example.com/v1
tags:
  - name: books
    description: Catalogue
security:
  - bearer: []
paths:
  /books:
    get:
      tags: [books]
      summary: Lists the books
      parameters:
        - { name: limit, in: query, schema: { type: integer, default: 20 } }
      responses:
        "200":
          description: List
          content:
            application/json:
              schema: { type: array, items: { $ref: "#/components/schemas/Book" } }
    post:
      tags: [books]
      summary: Adds a book
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/Book" }
      responses:
        "201": { description: Created }
  /books/{id}:
    get:
      tags: [books]
      summary: Reads a book
      parameters:
        - { name: id, in: path, required: true, schema: { type: integer, example: 7 } }
      responses:
        "200":
          description: The book
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Book" }
        "404": { description: Not found }
components:
  securitySchemes:
    bearer: { type: http, scheme: bearer }
  schemas:
    Book:
      type: object
      required: [title]
      properties:
        id: { type: integer, readOnly: true }
        title: { type: string, example: The Name of the Rose }
        sequel: { $ref: "#/components/schemas/Book" }
`;

@Component({
  selector: 'app-openapi-viewer',
  imports: [ShareLink, PrivacyNote, FileDrop, CopyButton, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './openapi-viewer.page.html',
  styleUrl: './openapi-viewer.page.scss',
})
export class OpenapiViewerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxOperations = MAX_OPERATIONS;
  protected readonly text = signal('');
  protected readonly spec = signal<Spec | null>(null);
  private readonly failure = signal<SpecError | { code: 'read' } | null>(null);
  protected readonly query = signal('');
  protected readonly openOps = signal<ReadonlySet<string>>(new Set());
  protected readonly openSchemas = signal<ReadonlySet<string>>(new Set());
  protected readonly limit = linkedSignal({ source: () => [this.spec(), this.query()], computation: () => PAGE_SIZE });
  /** Server scelto; torna al primo quando cambia il documento. */
  protected readonly server = linkedSignal(() => this.serverList()[0] ?? '');
  private readState = 0;

  protected readonly error = computed(() => {
    const e = this.failure();
    if (!e) return '';
    if (e.code !== 'syntax') return this.i18n.t('oav.err.' + e.code);
    const where = e.line === undefined ? '' : ' ' + this.i18n.t('oav.err.at', { line: e.line, column: e.column ?? 1 });
    return this.i18n.t('oav.err.syntax', { message: e.message }) + where;
  });
  protected readonly info = computed(() => {
    const spec = this.spec();
    return spec ? { ...infoOf(spec), kind: spec.swagger ? 'Swagger' : 'OpenAPI', spec: spec.version } : null;
  });
  protected readonly serverList = computed(() => {
    const spec = this.spec();
    return spec ? servers(spec) : [];
  });
  private readonly all = computed(() => {
    const spec = this.spec();
    return spec ? operations(spec) : { list: [], truncated: false };
  });
  protected readonly total = computed(() => this.all().list.length);
  protected readonly truncated = computed(() => this.all().truncated);
  private readonly found = computed(() => searchOperations(this.all().list, this.query()));
  protected readonly foundCount = computed(() => this.found().length);
  protected readonly groups = computed(() => {
    const spec = this.spec();
    return spec ? groupByTag(spec, this.found().slice(0, this.limit())) : [];
  });
  protected readonly refs = computed(() => {
    const spec = this.spec();
    return spec ? findRefs(spec.doc) : { remote: [], missing: [] };
  });
  protected readonly schemas = computed(() => {
    const spec = this.spec();
    return spec ? namedSchemas(spec) : [];
  });

  /** Dettagli delle sole operazioni aperte. */
  protected readonly details = computed(() => {
    const spec = this.spec();
    const open = this.openOps();
    const out = new Map<string, ReturnType<OpenapiViewerPage['buildDetail']>>();
    if (spec) for (const op of this.all().list) if (open.has(op.key)) out.set(op.key, this.buildDetail(spec, op));
    return out;
  });
  protected readonly curls = computed(() => {
    const spec = this.spec();
    const server = this.server();
    const out = new Map<string, string>();
    if (spec) for (const [key, d] of this.details()) out.set(key, curlCommand(spec, d.op, d.raw, server));
    return out;
  });
  protected readonly schemaTables = computed(() => {
    const spec = this.spec();
    const open = this.openSchemas();
    const out = new Map<string, SchemaTable>();
    if (spec) for (const s of this.schemas()) if (open.has(s.ref)) out.set(s.ref, schemaRows(spec.doc, { $ref: s.ref }));
    return out;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ query: this.query().slice(0, 200) });
  protected restoreShared(data: ShareData): void {
    if (typeof data['query'] === 'string') this.query.set(data['query']);
  }

  constructor() {
    this.i18n.register(OAV_DICTIONARIES);
  }

  private buildDetail(spec: Spec, op: Operation) {
    const raw = operationDetail(spec, op);
    const view = (b: Body): BodyView => ({
      mime: b.mime,
      schema: b.schema === undefined ? null : schemaRows(spec.doc, b.schema),
      example: b.example === undefined ? '' : pretty(b.example),
    });
    return {
      op,
      raw,
      body: raw.body && { ...raw.body, bodies: raw.body.bodies.map(view) },
      responses: raw.responses.map((r) => ({ ...r, bodies: r.bodies.map(view) })),
    };
  }

  protected show(): void {
    this.readState++;
    this.openOps.set(new Set());
    this.openSchemas.set(new Set());
    const r = parseSpec(this.text());
    this.spec.set(r.ok ? r.spec : null);
    this.failure.set(r.ok ? null : r.error);
  }

  protected setText(value: string): void {
    this.readState++;
    this.text.set(value);
    this.failure.set(null);
  }

  protected async load(file: File): Promise<void> {
    const token = ++this.readState;
    if (file.size > MAX_CHARS) {
      this.spec.set(null);
      this.failure.set({ code: 'tooBig' });
      return;
    }
    try {
      const content = await file.text();
      // nel frattempo l'utente ha scritto, cancellato o scelto un altro file
      if (token !== this.readState) return;
      this.text.set(content);
      this.show();
    } catch {
      if (token === this.readState) this.failure.set({ code: 'read' });
    }
  }

  protected loadExample(): void {
    this.text.set(this.i18n.lang() === 'en' ? EXAMPLE_EN : EXAMPLE);
    this.query.set('');
    this.show();
  }

  protected clear(): void {
    this.readState++;
    this.text.set('');
    this.query.set('');
    this.spec.set(null);
    this.failure.set(null);
    this.openOps.set(new Set());
    this.openSchemas.set(new Set());
  }

  protected toggle(target: 'ops' | 'schemas', key: string): void {
    const state = target === 'ops' ? this.openOps : this.openSchemas;
    state.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected more(): void {
    this.limit.update((n) => n + PAGE_SIZE);
  }

  protected indent(depth: number): string {
    return `${Math.min(depth, 8) * 0.9}rem`;
  }
}
