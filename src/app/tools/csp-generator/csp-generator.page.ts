// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ALGORITHMS, BUILDER_DIRECTIVES, FORMATS, MAX_HASH_INPUT, PRESETS, UPGRADE, addSource, analyzePolicy, buildPolicy, cspHash, extractInline,
  extractPolicy, formatPolicy, parsePolicy, toBuilder,
  type Algorithm, type Finding, type Format, type Inline, type PresetId, type Values,
} from './csp-generator';
import { CSPG_DICTIONARIES } from './csp-generator.i18n';
import { SHARE_SCHEMA } from './csp-generator.share';

type Mode = 'build' | 'analyze' | 'hash';

interface Hashed {
  kind: Inline['kind'];
  source: string;
  preview: string;
}

const MAX_BLOCKS = 50;

@Component({
  selector: 'app-csp-generator',
  imports: [CopyButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csp-generator.page.html',
  styleUrl: './csp-generator.page.scss',
})
export class CspGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('build');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['build', 'analyze', 'hash'] as const).map((value) => ({ value, label: this.i18n.t('cspg.mode.' + value) })),
  );

  // costruttore
  protected readonly presets: readonly PresetId[] = ['balanced', 'strict', 'api'];
  protected readonly values = signal<Values>({ ...PRESETS.balanced.values });
  protected readonly upgrade = signal(PRESETS.balanced.upgrade);
  protected readonly format = signal<Format>('header');
  protected readonly formatOptions = computed<SegmentOption<Format>[]>(() =>
    FORMATS.map((value) => ({ value, label: this.i18n.t('cspg.format.' + value) })),
  );
  protected readonly reportOnly = signal(false);
  protected readonly directives = computed(() => {
    const known: readonly string[] = BUILDER_DIRECTIVES;
    return [...known, ...Object.keys(this.values()).filter((n) => !known.includes(n))];
  });
  protected readonly built = computed(() => buildPolicy(this.values(), this.upgrade()));
  protected readonly output = computed(() => formatPolicy(this.built().policy, this.format(), this.reportOnly()));
  protected readonly buildFindings = computed(() =>
    analyzePolicy(parsePolicy(this.built().policy), { meta: this.format() === 'meta', reportOnly: this.reportOnly() }),
  );

  // analisi
  protected readonly input = signal('');
  protected readonly extracted = computed(() => (this.input().trim() ? extractPolicy(this.input()) : null));
  protected readonly parsed = computed(() => {
    const e = this.extracted();
    return e ? parsePolicy(e.policy) : null;
  });
  protected readonly parsedRows = computed(() => [...(this.parsed()?.directives ?? [])].map(([name, list]) => ({ name, value: list.join(' ') })));
  /** Direttive senza valore che il costruttore, fatto di campi di testo, non può tenere. */
  protected readonly dropped = computed(() => this.parsedRows().filter((r) => !r.value && r.name !== UPGRADE).map((r) => r.name).join(', '));
  protected readonly analyzeFindings = computed(() => {
    const e = this.extracted();
    const p = this.parsed();
    return e && p ? analyzePolicy(p, { meta: e.source === 'meta', reportOnly: e.reportOnly }) : [];
  });
  protected readonly report = computed(() =>
    this.analyzeFindings().map((f) => `${this.i18n.t('cspg.level.' + f.level)}: ${this.message(f)}`).join('\n'),
  );

  // hash
  protected readonly algorithms = ALGORITHMS;
  protected readonly algorithm = signal<Algorithm>('sha256');
  protected readonly code = signal('');
  protected readonly hashes = signal<Hashed[]>([]);
  protected readonly hashError = signal('');
  protected readonly added = signal('');
  private request = 0;

  // Link di condivisione: policy e impostazioni, non il codice di cui calcolare l'hash
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, input: this.input, format: this.format, reportOnly: this.reportOnly };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), policy: this.built().policy });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    if (typeof data['policy'] === 'string') this.load(data['policy']);
  }

  constructor() {
    this.i18n.register(CSPG_DICTIONARIES);
  }

  private load(policy: string): void {
    const preset = toBuilder(policy);
    this.values.set(preset.values);
    this.upgrade.set(preset.upgrade);
  }

  protected setValue(name: string, value: string): void {
    this.values.update((v) => ({ ...v, [name]: value }));
  }

  protected usePreset(id: PresetId): void {
    this.values.set({ ...PRESETS[id].values });
    this.upgrade.set(PRESETS[id].upgrade);
  }

  protected clearBuilder(): void {
    this.values.set({});
    this.upgrade.set(false);
  }

  protected openInBuilder(): void {
    const e = this.extracted();
    if (!e) return;
    this.load(e.policy);
    this.reportOnly.set(e.reportOnly);
    this.mode.set('build');
  }

  protected message(f: Finding): string {
    return this.i18n.t('cspg.w.' + f.code, { d: f.d, v: f.v });
  }

  protected setCode(value: string): void {
    this.request++;
    this.code.set(value);
    this.clearResults();
  }

  protected setAlgorithm(value: Algorithm): void {
    this.request++;
    this.algorithm.set(value);
    this.clearResults();
  }

  private clearResults(): void {
    this.hashes.set([]);
    this.hashError.set('');
    this.added.set('');
  }

  protected async computeHashes(): Promise<void> {
    const request = ++this.request;
    this.clearResults();
    const code = this.code();
    if (code.length > MAX_HASH_INPUT) {
      this.hashError.set(this.i18n.t('cspg.err.tooLong'));
      return;
    }
    const blocks = extractInline(code).slice(0, MAX_BLOCKS);
    if (!blocks.length) {
      this.hashError.set(this.i18n.t(code ? 'cspg.err.noInline' : 'cspg.err.empty'));
      return;
    }
    const algorithm = this.algorithm();
    const out = await Promise.all(
      blocks.map(async (b) => ({ kind: b.kind, source: await cspHash(b.content, algorithm), preview: b.content.trim().slice(0, 60) })),
    );
    if (request === this.request) this.hashes.set(out);
  }

  protected add(h: Hashed): void {
    const directive = h.kind === 'script' ? 'script-src' : 'style-src';
    this.values.update((v) => {
      // senza il campo specifico si parte da default-src, per non perdere le sorgenti già ammesse
      const base = v[directive]?.trim() ? v : { ...v, [directive]: v['default-src'] ?? '' };
      return addSource(base, directive, h.source);
    });
    this.added.set(this.i18n.t('cspg.hash.added', { d: directive }));
  }
}
