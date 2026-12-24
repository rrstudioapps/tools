// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { convertSeparators } from '../matrix-calculator/matrix-calculator';
import {
  KINDS, LISTED, SequenceError, formatFrac, parseIndex, parseSpec, parseTerms, recognize, sum, term, terms,
  type Kind, type Lang, type Match, type Spec,
} from './number-sequence';
import { NSQ_DICTIONARIES } from './number-sequence.i18n';
import { SHARE_SCHEMA } from './number-sequence.share';

type Mode = 'recognize' | 'generate';
/** Successivi mostrati per ogni successione riconosciuta. */
const NEXT = 5;

interface Found {
  match: Match;
  name: string;
  formula: string;
  next: string;
}

interface Generated {
  formula: string;
  n: string;
  term: string;
  sum: string;
  list: string;
}

@Component({
  selector: 'app-number-sequence',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './number-sequence.page.html',
  styleUrl: './number-sequence.page.scss',
})
export class NumberSequencePage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('recognize');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'recognize', label: this.i18n.t('nsq.mode.recognize') },
    { value: 'generate', label: this.i18n.t('nsq.mode.generate') },
  ]);
  protected readonly kinds = KINDS;
  protected readonly input = signal('2 6 18 54');
  protected readonly kind = signal<Kind>('arithmetic');
  protected readonly first = signal('1');
  protected readonly step = signal('1');
  protected readonly n = signal('10');
  protected readonly withParams = computed(() => ['arithmetic', 'geometric', 'fibonacci'].includes(this.kind()));

  private readonly recognized = computed<{ found: Found[] | null; error: string }>(() => {
    const lang = this.i18n.lang();
    try {
      const values = parseTerms(this.input(), lang);
      if (values.length === 0) return { found: null, error: '' };
      const found = recognize(values).map((match) => ({
        match,
        name: this.i18n.t('nsq.kind.' + match.spec.kind),
        formula: this.formula(match.spec, lang),
        next: this.join(terms(match.spec, match.next, NEXT).map((v) => formatFrac(v, lang)), lang),
      }));
      return { found, error: '' };
    } catch (e) {
      return { found: null, error: this.message(e) };
    }
  });

  private readonly generated = computed<{ out: Generated | null; error: string }>(() => {
    const lang = this.i18n.lang();
    try {
      const spec = parseSpec(this.kind(), this.first(), this.step());
      const n = parseIndex(this.n());
      const value = formatFrac(term(spec, n), lang);
      const count = n < BigInt(LISTED) ? Number(n) : LISTED;
      return {
        out: {
          formula: this.formula(spec, lang),
          n: String(n),
          term: value,
          sum: formatFrac(sum(spec, n), lang),
          list: this.join(terms(spec, 1n, count).map((v) => formatFrac(v, lang)), lang),
        },
        error: '',
      };
    } catch (e) {
      return { out: null, error: this.message(e) };
    }
  });

  protected readonly found = computed(() => this.recognized().found);
  protected readonly out = computed(() => this.generated().out);
  protected readonly error = computed(() => (this.mode() === 'recognize' ? this.recognized().error : this.generated().error));

  protected readonly copyText = computed(() => {
    if (this.mode() === 'recognize') {
      return (this.found() ?? [])
        .map((f) => `${f.name}: ${f.formula}\n${this.i18n.t('nsq.next')}: ${f.next}`)
        .join('\n');
    }
    const o = this.out();
    if (!o) return '';
    return [
      o.formula,
      `${this.i18n.t('nsq.term', { n: o.n })}: ${o.term}`,
      `${this.i18n.t('nsq.sum', { n: o.n })}: ${o.sum}`,
      `${this.i18n.t('nsq.list')}: ${o.list}`,
    ].join('\n');
  });

  // Link di condivisione: i campi, nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, input: this.input, kind: this.kind, first: this.first, step: this.step, n: this.n };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), lang: this.i18n.lang() });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const from = data['lang'] === 'en' ? 'en' : 'it';
    const to = this.i18n.lang();
    for (const s of [this.input, this.first, this.step]) s.set(convertSeparators(s(), from, to));
  }

  constructor() {
    this.i18n.register(NSQ_DICTIONARIES);
  }

  protected clear(): void {
    if (this.mode() === 'recognize') {
      this.input.set('');
      return;
    }
    this.first.set('');
    this.step.set('');
    this.n.set('');
  }

  protected setKind(kind: Kind): void {
    this.kind.set(kind);
    // ragione 1 non dice nulla: per le geometriche si parte da 2
    if (kind === 'geometric' && this.step() === '1') this.step.set('2');
  }

  /** Porta nel generatore una successione riconosciuta, sul primo termine non ancora scritto. */
  protected use(match: Match): void {
    const lang = this.i18n.lang();
    this.kind.set(match.spec.kind);
    this.first.set(formatFrac(match.spec.first, lang));
    this.step.set(formatFrac(match.spec.step, lang));
    this.n.set(String(match.next));
    this.mode.set('generate');
  }

  private join(values: string[], lang: Lang): string {
    return values.join(lang === 'it' ? '; ' : ', ');
  }

  private formula(spec: Spec, lang: Lang): string {
    const show = (v: Spec['first']) => {
      const text = formatFrac(v, lang);
      return v.n < 0n || text.includes('/') ? `(${text})` : text;
    };
    const params = { a: show(spec.first), b: show(spec.step) };
    return this.i18n.t('nsq.formula.' + spec.kind, params);
  }

  private message(e: unknown): string {
    if (!(e instanceof SequenceError)) throw e;
    return this.i18n.t('nsq.err.' + e.code, e.params);
  }
}
