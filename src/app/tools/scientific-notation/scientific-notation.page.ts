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
  MAX_SIG, SHOWN_DIGITS, compute, eText, engineering, parseNumber, powerText, roundSig, scientific, siText, toDecimal, truncate,
  type Dec, type Op, type Parsed,
} from './scientific-notation';
import { SCN_DICTIONARIES } from './scientific-notation.i18n';
import { SHARE_SCHEMA } from './scientific-notation.share';

type Mode = 'convert' | 'calc';

interface Form {
  key: 'sci' | 'eng' | 'si' | 'dec' | 'e';
  text: string;
}

const OPS: { value: Op; symbol: string }[] = [
  { value: 'add', symbol: '+' },
  { value: 'sub', symbol: '−' },
  { value: 'mul', symbol: '×' },
  { value: 'div', symbol: '÷' },
];

@Component({
  selector: 'app-scientific-notation',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scientific-notation.page.html',
  styleUrl: './scientific-notation.page.scss',
})
export class ScientificNotationPage {
  protected readonly i18n = inject(I18nService);
  protected readonly ops = OPS;

  protected readonly mode = signal<Mode>('convert');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'convert', label: this.i18n.t('scn.mode.convert') },
    { value: 'calc', label: this.i18n.t('scn.mode.calc') },
  ]);
  protected readonly value = signal('0,000047');
  protected readonly b = signal('2,5e3');
  protected readonly op = signal<Op>('mul');
  protected readonly sig = signal('');
  protected readonly unit = signal('');

  private readonly parsedA = computed<Parsed>(() => parseNumber(this.value(), this.i18n.lang()));
  private readonly parsedB = computed<Parsed>(() => parseNumber(this.b(), this.i18n.lang()));

  private errorOf(p: Parsed): string {
    return p.ok || p.error === 'empty' ? '' : this.i18n.t('scn.err.' + p.error);
  }
  protected readonly errorA = computed(() => this.errorOf(this.parsedA()));
  protected readonly errorB = computed(() => this.errorOf(this.parsedB()));

  /** Cifre significative richieste: null se il campo è vuoto, NaN se non valido. */
  private readonly sigNum = computed(() => {
    const t = this.sig().trim();
    if (t === '') return null;
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    return n >= 1 && n <= MAX_SIG ? n : NaN;
  });
  protected readonly sigError = computed(() => Number.isNaN(this.sigNum()));

  protected readonly view = computed(() => {
    const lang = this.i18n.lang();
    const a = this.parsedA();
    const wanted = this.sigNum();
    if (!a.ok || Number.isNaN(wanted)) return null;
    if (this.mode() === 'convert') {
      const d = wanted === null ? a.value : roundSig(a.value, wanted);
      const notes = [this.i18n.t('scn.sig.count', { n: a.value.digits.length })];
      if (a.ambiguous) notes.push(this.i18n.t('scn.sig.ambiguous'));
      return { forms: this.forms(d), notes, exact: '' };
    }
    const b = this.parsedB();
    if (!b.ok) return null;
    const r = compute(a.value, this.op(), b.value);
    if (!r.ok) return null;
    const notes: string[] = [];
    if (wanted !== null) notes.push(this.i18n.t('scn.rule.manual', { n: wanted }));
    else if (r.rule === 'sig') notes.push(this.i18n.t('scn.rule.sig', { n: r.sig }));
    else if (r.rule === 'place') notes.push(this.i18n.t('scn.rule.place', { p: powerText({ mantissa: '1', exp: r.place }) }));
    const d = wanted === null ? r.rounded : roundSig(r.exact, wanted);
    // una divisione che non termina si mostra troncata, con i puntini
    const exact = r.truncated ? toDecimal(truncate(r.exact, SHOWN_DIGITS), lang) + '…' : toDecimal(r.exact, lang);
    return { forms: this.forms(d), notes, exact };
  });

  protected readonly divZero = computed(() => {
    const b = this.parsedB();
    return this.mode() === 'calc' && this.op() === 'div' && b.ok && b.value.digits === '0';
  });

  private forms(d: Dec): Form[] {
    const lang = this.i18n.lang();
    const sci = scientific(d, lang);
    return [
      { key: 'sci', text: powerText(sci) },
      { key: 'eng', text: powerText(engineering(d, lang)) },
      { key: 'si', text: siText(d, lang, this.unit()) ?? this.i18n.t('scn.si.none') },
      { key: 'dec', text: toDecimal(d, lang) },
      { key: 'e', text: eText(sci) },
    ];
  }

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    return v.forms.map((f) => `${this.i18n.t('scn.form.' + f.key)}: ${f.text}`).join('\n');
  });

  // Link di condivisione: nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, value: this.value, b: this.b, op: this.op, sig: this.sig, unit: this.unit };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SCN_DICTIONARIES);
  }

  protected clear(): void {
    this.value.set('');
    this.b.set('');
    this.sig.set('');
    this.unit.set('');
  }
}
