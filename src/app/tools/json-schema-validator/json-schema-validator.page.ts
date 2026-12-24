// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { JSON_ERROR_DICTIONARIES } from '../json-formatter/json-error.i18n';
import { MAX_INPUT, type CheckResult, type Source } from './check';
import type { Issue, Options, Warning } from './json-schema-validator';
import { JSV_DICTIONARIES } from './json-schema-validator.i18n';
import { SHARE_SCHEMA } from './json-schema-validator.share';
import { CheckTimeout, StaleCheck, ValidatorClient } from './validator-client';

const SAMPLE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  required: ['name', 'email'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 2 },
    email: { type: 'string', format: 'email' },
    age: { type: 'integer', minimum: 18 },
    tags: { type: 'array', items: { $ref: '#/$defs/tag' }, uniqueItems: true },
  },
  $defs: { tag: { type: 'string', pattern: '^[a-z]+$' } },
};
const SAMPLE_DATA = { name: 'Ada', email: 'ada.example.com', age: 17, tags: ['admin', 'admin'] };

type State = { kind: 'idle' | 'busy' | 'timeout' | 'failed' } | CheckResult;

@Component({
  selector: 'app-json-schema-validator',
  imports: [CopyButton, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-schema-validator.page.html',
  styleUrl: './json-schema-validator.page.scss',
})
export class JsonSchemaValidatorPage {
  protected readonly i18n = inject(I18nService);
  private readonly client = new ValidatorClient();

  protected readonly schemaText = signal('');
  protected readonly dataText = signal('');
  protected readonly draft = signal<Options['draft']>('auto');
  protected readonly formats = signal(true);
  protected readonly state = signal<State>({ kind: 'idle' });

  protected readonly drafts = computed<SegmentOption<Options['draft']>[]>(() => [
    { value: 'auto', label: this.i18n.t('jsv.draft.auto') },
    { value: '07', label: 'Draft 7' },
    { value: '2020', label: '2020-12' },
  ]);

  protected readonly result = computed(() => {
    const s = this.state();
    return s.kind === 'done' ? s.result : null;
  });

  /** Messaggio per tutto ciò che non è un esito di validazione. */
  protected readonly problem = computed<{ text: string; source: Source | null } | null>(() => {
    const s = this.state();
    switch (s.kind) {
      case 'empty':
      case 'tooLarge':
        return {
          source: s.source,
          text: this.i18n.t('jsv.problem.' + s.kind, { what: this.name(s.source), max: this.number(MAX_INPUT) }),
        };
      case 'syntax': {
        const why = this.i18n.t('jerr.' + s.problem.kind, 'what' in s.problem ? { what: s.problem.what } : undefined);
        const at = s.line === null || s.column === null ? '' : ' ' + this.i18n.t('jsv.problem.at', { line: s.line, column: s.column });
        return { source: s.source, text: `${this.i18n.t('jsv.problem.syntax', { what: this.name(s.source) })}${at}: ${why}` };
      }
      case 'tooDeep':
      case 'timeout':
      case 'failed':
        return { source: null, text: this.i18n.t('jsv.problem.' + s.kind) };
      default:
        return null;
    }
  });

  protected readonly errors = computed(() =>
    (this.result()?.errors ?? []).map((e) => ({
      at: e.instancePath || this.i18n.t('jsv.root'),
      message: this.message(e),
      schemaPath: e.schemaPath || this.i18n.t('jsv.root'),
    })),
  );

  protected readonly warnings = computed(() =>
    (this.result()?.warnings ?? []).map((w: Warning) => ({
      message: this.i18n.t('jsv.warn.' + w.code, { detail: w.detail }),
      path: w.path || this.i18n.t('jsv.root'),
    })),
  );

  protected readonly verdict = computed(() => {
    const r = this.result();
    if (!r) return '';
    if (!r.valid) return this.i18n.t(r.errorCount === 1 ? 'jsv.invalid.one' : 'jsv.invalid', { n: this.number(r.errorCount) });
    return this.i18n.t(r.incomplete ? 'jsv.validPartial' : 'jsv.valid');
  });

  protected readonly report = computed(() =>
    [
      this.verdict(),
      ...this.errors().map((e) => `${e.at}: ${e.message} [${e.schemaPath}]`),
      ...this.warnings().map((w) => `${this.i18n.t('jsv.warning')} ${w.path}: ${w.message}`),
    ].join('\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ draft: this.draft(), formats: this.formats() });

  constructor() {
    this.i18n.register(JSON_ERROR_DICTIONARIES);
    this.i18n.register(JSV_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.client.dispose());
  }

  protected restoreShared(data: ShareData): void {
    const { draft, formats } = data;
    if (draft === 'auto' || draft === '07' || draft === '2020') this.setDraft(draft);
    if (typeof formats === 'boolean') this.setFormats(formats);
  }

  protected setText(source: Source, value: string): void {
    (source === 'schema' ? this.schemaText : this.dataText).set(value);
    this.reset();
  }

  protected setDraft(value: Options['draft']): void {
    this.draft.set(value);
    this.reset();
  }

  protected setFormats(value: boolean): void {
    this.formats.set(value);
    this.reset();
  }

  protected async onFile(source: Source, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    // un file enorme non si legge nemmeno: in UTF-8 un carattere occupa al massimo 4 byte
    if (file.size > MAX_INPUT * 4) {
      this.client.cancel();
      this.state.set({ kind: 'tooLarge', source });
      return;
    }
    this.setText(source, await file.text());
  }

  protected loadSample(): void {
    this.schemaText.set(JSON.stringify(SAMPLE_SCHEMA, null, 2));
    this.dataText.set(JSON.stringify(SAMPLE_DATA, null, 2));
    this.reset();
  }

  protected clear(): void {
    this.schemaText.set('');
    this.dataText.set('');
    this.reset();
  }

  protected async run(): Promise<void> {
    this.state.set({ kind: 'busy' });
    try {
      this.state.set(await this.client.run(this.schemaText(), this.dataText(), { draft: this.draft(), formats: this.formats(), patterns: true }));
    } catch (e) {
      if (!(e instanceof StaleCheck)) this.state.set({ kind: e instanceof CheckTimeout ? 'timeout' : 'failed' });
    }
  }

  /** Un esito vale solo per i testi e le opzioni da cui è nato. */
  private reset(): void {
    this.client.cancel();
    this.state.set({ kind: 'idle' });
  }

  private name(source: Source): string {
    return this.i18n.t('jsv.name.' + source);
  }

  private number(n: number): string {
    return new Intl.NumberFormat(this.i18n.locale()).format(n);
  }

  private message(e: Issue): string {
    return this.i18n.t('jsv.err.' + e.code, e.params);
  }
}
