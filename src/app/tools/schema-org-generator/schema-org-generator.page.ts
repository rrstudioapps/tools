// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SOG_DICTIONARIES } from './schema-org-generator.i18n';
import { MAX_PAIRS, SHARE_SCHEMA, maxLength } from './schema-org-generator.share';
import { FIELDS, SCHEMA_TYPES, buildSchema, scriptTag, type FieldDef, type Pair, type SchemaType } from './schema-org-generator';

type ListKey = 'faq' | 'crumbs';

const emptyPairs = (): Pair[] => [{ a: '', b: '' }, { a: '', b: '' }];
const toFlat = (pairs: readonly Pair[]): string[] => pairs.flatMap((p) => [p.a, p.b]);
const toPairs = (flat: readonly string[]): Pair[] =>
  Array.from({ length: Math.ceil(flat.length / 2) }, (_, i) => ({ a: flat[i * 2] ?? '', b: flat[i * 2 + 1] ?? '' }));

@Component({
  selector: 'app-schema-org-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './schema-org-generator.page.html',
  styleUrl: './schema-org-generator.page.scss',
})
export class SchemaOrgGeneratorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly types = SCHEMA_TYPES;
  protected readonly maxPairs = MAX_PAIRS;
  protected readonly maxLength = maxLength;

  protected readonly type = signal<SchemaType>('Article');
  /** I valori restano cambiando tipo: nome, indirizzo, immagine e simili si riusano. */
  protected readonly values = signal<Record<string, string>>({});
  private readonly faq = signal<Pair[]>(emptyPairs());
  private readonly crumbs = signal<Pair[]>(emptyPairs());

  protected readonly fields = computed(() => FIELDS[this.type()]);
  protected readonly list = computed<ListKey | null>(() => (this.type() === 'FAQPage' ? 'faq' : this.type() === 'BreadcrumbList' ? 'crumbs' : null));
  protected readonly pairs = computed(() => (this.list() === 'crumbs' ? this.crumbs() : this.faq()));
  private readonly result = computed(() => buildSchema(this.type(), this.values(), this.faq(), this.crumbs()));
  protected readonly output = computed(() => scriptTag(this.result().data));
  private readonly invalid = computed(() => new Set(this.result().errors.map((e) => e.field)));
  protected readonly missing = computed(() => this.result().missing.map((k) => this.i18n.t('sog.f.' + k)).join(', '));
  protected readonly errors = computed(() =>
    this.result().errors.map((e) => {
      const line = e.line === undefined ? '' : ` (${this.i18n.t('sog.line', { n: e.line })})`;
      return `${this.i18n.t('sog.f.' + e.field)}${line}: ${this.i18n.t('sog.e.' + e.code)}`;
    }),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    ...Object.fromEntries(Object.entries(this.values()).filter(([, v]) => v !== '')),
    type: this.type(),
    faq: toFlat(this.faq()),
    crumbs: toFlat(this.crumbs()),
  });

  constructor() {
    this.i18n.register(SOG_DICTIONARIES);
  }

  /** `data` è già filtrato dallo schema: tipi e valori ammessi. */
  protected restoreShared(data: ShareData): void {
    const { type, faq, crumbs, ...values } = data;
    if (type !== undefined) this.type.set(type as SchemaType);
    if (Array.isArray(faq)) this.faq.set(toPairs(faq));
    if (Array.isArray(crumbs)) this.crumbs.set(toPairs(crumbs));
    this.values.set(values as Record<string, string>);
  }

  protected setType(value: string): void {
    this.type.set(value as SchemaType);
  }

  protected value(d: FieldDef): string {
    return this.values()[d.key] ?? d.options?.[0] ?? '';
  }

  protected setValue(key: string, value: string): void {
    this.values.update((v) => ({ ...v, [key]: value }));
  }

  protected bad(key: string): boolean {
    return this.invalid().has(key);
  }

  protected optionLabel(key: string, option: string): string {
    return this.i18n.t(`sog.o.${key}.${option || 'none'}`);
  }

  protected setPair(index: number, side: keyof Pair, value: string): void {
    this.updatePairs((list) => list.map((p, i) => (i === index ? { ...p, [side]: value } : p)));
  }

  protected addPair(): void {
    this.updatePairs((list) => (list.length < MAX_PAIRS ? [...list, { a: '', b: '' }] : list));
  }

  protected removePair(index: number): void {
    this.updatePairs((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : [{ a: '', b: '' }]));
  }

  private updatePairs(change: (list: Pair[]) => Pair[]): void {
    (this.list() === 'crumbs' ? this.crumbs : this.faq).update(change);
  }

  protected clear(): void {
    this.values.set({});
    this.faq.set(emptyPairs());
    this.crumbs.set(emptyPairs());
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output()), this.i18n.t('sog.file'), 'text/html;charset=utf-8');
  }
}
